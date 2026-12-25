import {z} from 'zod';
// Use the interpreter so strict production CSP never probes dynamic code execution.
z.config({jitless:true});
export {z};
