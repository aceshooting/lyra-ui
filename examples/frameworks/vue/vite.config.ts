import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    // Without this, Vue looks for a Vue component behind each tag and warns that it found none.
    vue({ template: { compilerOptions: { isCustomElement: (tag) => tag.startsWith('lr-') } } }),
  ],
});
