import { useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { getPublishedPage } from '../utils/pagePublication';
import { fixedPhoto } from '../data/pagePhotos';
import { resolveMediaUrl } from '../services/adminApi';

export function usePagePhoto(slug) {
  const { pagesList = [] } = useApp();
  const page = getPublishedPage(pagesList.find(p => p.slug === slug), true);
  return useCallback((key, fallback) => resolveMediaUrl(fixedPhoto(page, slug, key) || fallback), [page, slug]);
}
