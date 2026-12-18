import type { GetServerSideProps } from 'next';
import Portal from '@/src/connected/Portal';
import { catalog } from '@/src/connected/catalog';

export const getServerSideProps: GetServerSideProps = async ({ params, query, res }) => {
  const path = params?.path;
  if (path && (!Array.isArray(path) || path.length !== 1 || !catalog.some((entry) => entry.slug === path[0])))
    return { notFound: true };
  res.setHeader('Cache-Control', 'private, no-store');
  return { props: { slug: path?.[0] ?? null, bangla: query.lang === 'bn', light: query.lite === '1' } };
};
export default Portal;
