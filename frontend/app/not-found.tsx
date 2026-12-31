import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md p-10 text-center">
      <h1 className="font-display text-3xl font-semibold">Page not found</h1>
      <Link href="/" className="mt-4 inline-block font-semibold text-brand-700 underline">Go home</Link>
    </main>
  );
}
