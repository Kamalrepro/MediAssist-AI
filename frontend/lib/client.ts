// The API implementation used by screens. The demo build aliases this module to demo/client.ts.
import { httpApi } from "./api";

export const api = httpApi;
export const IS_DEMO_BUILD = false;
