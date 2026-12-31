"""Provider-independent LLM layer. Each adapter turns (system, text, attachments) into a parsed JSON object.

Adding a provider = subclass LLMProvider and register it in `get_provider`.
"""
import base64
import json
import re
from dataclasses import dataclass

import httpx

from ..config import Settings, get_settings


class ProviderError(RuntimeError):
    """The AI provider failed or returned unusable output. Callers fall back safely."""


class ProviderNotConfigured(ProviderError):
    pass


@dataclass
class Attachment:
    data: bytes
    mime_type: str  # image/jpeg | image/png | image/webp | application/pdf


def parse_json_object(text: str) -> dict:
    """Extracts the first JSON object from a model reply (tolerates code fences)."""
    if not text:
        raise ProviderError("Empty response from AI provider")
    cleaned = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.MULTILINE).strip()
    try:
        value = json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if not match:
            raise ProviderError("AI response was not JSON")
        try:
            value = json.loads(match.group(0))
        except json.JSONDecodeError as exc:
            raise ProviderError("AI response JSON could not be parsed") from exc
    if not isinstance(value, dict):
        raise ProviderError("AI response JSON was not an object")
    return value


class LLMProvider:
    name = "base"
    model = ""
    supports_pdf = True

    def __init__(self, settings: Settings):
        self.settings = settings

    def generate_json(self, system: str, user_text: str, attachments: list[Attachment] | None = None) -> dict:
        raise NotImplementedError

    def _post(self, url: str, headers: dict, body: dict) -> dict:
        try:
            resp = httpx.post(url, headers=headers, json=body, timeout=self.settings.ai_timeout_seconds)
        except httpx.HTTPError as exc:
            raise ProviderError(f"{self.name} request failed: {exc.__class__.__name__}") from exc
        if resp.status_code == 429:
            raise ProviderError(f"{self.name} rate limit reached; try again shortly")
        if resp.status_code >= 400:
            raise ProviderError(f"{self.name} returned HTTP {resp.status_code}")
        return resp.json()


class GeminiProvider(LLMProvider):
    name = "gemini"

    def __init__(self, settings: Settings):
        super().__init__(settings)
        if not settings.gemini_api_key:
            raise ProviderNotConfigured("GEMINI_API_KEY is not set")
        self.model = settings.gemini_model

    def generate_json(self, system, user_text, attachments=None):
        parts: list[dict] = [{"text": user_text}]
        for a in attachments or []:
            parts.append({"inline_data": {"mime_type": a.mime_type, "data": base64.b64encode(a.data).decode()}})
        body = {
            "system_instruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"temperature": 0, "responseMimeType": "application/json"},
        }
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        data = self._post(url, {"x-goog-api-key": self.settings.gemini_api_key}, body)
        try:
            text = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"])
        except (KeyError, IndexError) as exc:
            raise ProviderError("Gemini returned no content (possibly blocked by safety filters)") from exc
        return parse_json_object(text)


class ClaudeProvider(LLMProvider):
    name = "claude"

    def __init__(self, settings: Settings):
        super().__init__(settings)
        if not settings.anthropic_api_key:
            raise ProviderNotConfigured("ANTHROPIC_API_KEY is not set")
        self.model = settings.claude_model

    def generate_json(self, system, user_text, attachments=None):
        content: list[dict] = []
        for a in attachments or []:
            block_type = "document" if a.mime_type == "application/pdf" else "image"
            content.append({"type": block_type, "source": {"type": "base64", "media_type": a.mime_type,
                                                           "data": base64.b64encode(a.data).decode()}})
        content.append({"type": "text", "text": user_text + "\n\nRespond with the JSON object only."})
        body = {"model": self.model, "max_tokens": 4096, "temperature": 0, "system": system,
                "messages": [{"role": "user", "content": content}]}
        headers = {"x-api-key": self.settings.anthropic_api_key, "anthropic-version": "2023-06-01"}
        data = self._post("https://api.anthropic.com/v1/messages", headers, body)
        text = "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")
        return parse_json_object(text)


class OpenAIProvider(LLMProvider):
    name = "openai"

    def __init__(self, settings: Settings, base_url: str = "https://api.openai.com/v1", api_key: str | None = None,
                 model: str | None = None):
        super().__init__(settings)
        self.api_key = api_key if api_key is not None else settings.openai_api_key
        if not self.api_key and base_url.startswith("https://api.openai.com"):
            raise ProviderNotConfigured("OPENAI_API_KEY is not set")
        self.base_url = base_url.rstrip("/")
        self.model = model or settings.openai_model

    def generate_json(self, system, user_text, attachments=None):
        content: list[dict] = [{"type": "text", "text": user_text}]
        for a in attachments or []:
            b64 = base64.b64encode(a.data).decode()
            if a.mime_type == "application/pdf":
                content.append({"type": "file", "file": {"filename": "document.pdf",
                                                         "file_data": f"data:application/pdf;base64,{b64}"}})
            else:
                content.append({"type": "image_url", "image_url": {"url": f"data:{a.mime_type};base64,{b64}"}})
        body = {"model": self.model, "temperature": 0, "response_format": {"type": "json_object"},
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": content}]}
        headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
        data = self._post(f"{self.base_url}/chat/completions", headers, body)
        try:
            text = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError) as exc:
            raise ProviderError("OpenAI-compatible provider returned no content") from exc
        return parse_json_object(text)


class OpenAICompatibleProvider(OpenAIProvider):
    """Open-source models behind an OpenAI-compatible API (vLLM, Ollama, Groq, Together, etc.)."""

    name = "openai_compatible"
    supports_pdf = False

    def __init__(self, settings: Settings):
        if not settings.openai_compatible_base_url or not settings.openai_compatible_model:
            raise ProviderNotConfigured("OPENAI_COMPATIBLE_BASE_URL and OPENAI_COMPATIBLE_MODEL must be set")
        super().__init__(settings, base_url=settings.openai_compatible_base_url,
                         api_key=settings.openai_api_key or "", model=settings.openai_compatible_model)


_REGISTRY = {
    "gemini": GeminiProvider,
    "claude": ClaudeProvider,
    "openai": OpenAIProvider,
    "openai_compatible": OpenAICompatibleProvider,
}


def get_provider(settings: Settings | None = None) -> LLMProvider | None:
    """Returns the configured provider, or None when no key is set (callers then use the OCR-only fallback)."""
    settings = settings or get_settings()
    cls = _REGISTRY.get(settings.ai_provider)
    if cls is None:
        return None
    try:
        return cls(settings)
    except ProviderNotConfigured:
        return None
