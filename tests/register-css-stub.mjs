import { register } from 'node:module';

const source = `
  export function load(url, context, nextLoad) {
    if (url.endsWith('.css')) {
      return { format: 'module', source: 'export default Object.create(null);', shortCircuit: true };
    }
    return nextLoad(url, context);
  }
`;
register('data:text/javascript,' + encodeURIComponent(source), import.meta.url);
