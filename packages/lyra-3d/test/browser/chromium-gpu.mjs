// Hardware runs opt in explicitly. The default allows SwiftShader for functional checks.
const GPU_CONFIGURATIONS = {
  vulkan: {
    args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--disable-vulkan-surface', '--ignore-gpu-blocklist'],
    env: { VK_ICD_FILENAMES: process.env.VK_ICD_FILENAMES ?? '/usr/share/vulkan/icd.d/nvidia_icd.json' },
  },
  egl: {
    args: ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'],
    env: { __EGL_VENDOR_LIBRARY_FILENAMES: process.env.__EGL_VENDOR_LIBRARY_FILENAMES ?? '/usr/share/glvnd/egl_vendor.d/10_nvidia.json' },
  },
};

export function chromiumGpu(gpu, isChromium = true) {
  if (!gpu) return { args: ['--enable-unsafe-swiftshader'] };
  if (!isChromium || !Object.hasOwn(GPU_CONFIGURATIONS, gpu)) {
    throw new Error(`LYRA_3D_GPU=${gpu} needs Chromium and one of ${Object.keys(GPU_CONFIGURATIONS).join(', ')}`);
  }
  const { args, env } = GPU_CONFIGURATIONS[gpu];
  return { args, env: { ...process.env, ...env } };
}

export function checkHardwareRenderer(renderer) {
  if (!/NVIDIA|AMD|Radeon|Intel|Apple|Adreno|Mali/iu.test(renderer) ||
      /SwiftShader|llvmpipe|lavapipe|softpipe|software|WARP|Basic Render|virtual/iu.test(renderer)) {
    throw new Error(`Hardware renderer unconfirmed: ${renderer}`);
  }
}
