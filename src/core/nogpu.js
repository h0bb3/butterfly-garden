// Must stay the FIRST import of engine.js. The modules read the WebGPU constants (GPUTextureUsage, ...) while they load, so in a
// browser without WebGPU the bundle would throw before start() could say so. Empty stand-ins let it get there.
for (const n of ['GPUTextureUsage', 'GPUBufferUsage', 'GPUShaderStage']) globalThis[n] ??= {};
