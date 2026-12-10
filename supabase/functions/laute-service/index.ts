
import { createServiceHandler } from './handler.js';

Deno.serve(createServiceHandler((name: string) => Deno.env.get(name)));
