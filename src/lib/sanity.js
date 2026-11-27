import { dashboardUrl, dataset, projectId } from '../../abdimas-masjidulya/studio/content.mjs';

export async function readDashboardContent(signal) {
  const url = import.meta.env.DEV ? '/__sanity-dashboard' : dashboardUrl;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Sanity query failed (${response.status})`);
  const { result } = await response.json();
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new Error('Sanity returned an invalid dashboard result');
  }
  return result;
}

export function dashboardImageUrl(image, localAsset) {
  const source = image?.src;
  if (!source) return undefined;
  if (source.startsWith(`https://cdn.sanity.io/images/${projectId}/${dataset}/`)) {
    return `${source}?auto=format&w=1200&fit=max`;
  }
  return source.includes(':') || source.startsWith('//') ? undefined : localAsset(source);
}
