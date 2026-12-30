import { usePublicMetrics } from '@/hooks/usePublicMetrics'
import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState';
import ViewTabs from '@/components/ui/ViewTabs';
import React, { useState, useEffect, useMemo, useCallback, useRef, useDeferredValue, startTransition } from 'react';
import { MapPin, Loader, RefreshCw, Grid, Map as MapIcon, LocateFixed } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { api } from '../services/api';
import type { Place } from '../types/places';
import PlaceCard from '../features/discovery/PlaceCard';
import { DEFAULT_LIMIT } from '../constants/constants';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from '@/router';
import { cityCopy, cityPath, type City } from '@/seo/publicLocales';
import cities from '@/seo/cities.json';
import { useSEO } from '../hooks/useSEO';
import GameMap, { type GameMarkerContent } from '../features/map/Map/game/LazyGameMap';
import { generatePlaceImage } from '../helpers/helpers';
import SearchField from '@/components/ui/SearchField';
import { placeDetails, placeCoordinates } from '@/features/discovery/placeDetails';

const defaultArea = { latitude: 41.0082, longitude: 28.9784 };

type CursorType = {
  next: string | null;
  distance: number | null;
} | null;

const PlaceCardSkeleton = () => {
  const { theme } = useTheme();
  return (
    <div className="h-full animate-pulse overflow-hidden rounded-2xl border border-[var(--cv-surface-3)] p-1">
      <div className={`h-[220px] w-full rounded-xl ${theme === 'dark' ? 'bg-zinc-800' : 'bg-slate-100'}`} />
      <div className="space-y-2 px-3 py-2">
        <div className={`h-4 w-3/4 rounded-full ${theme === 'dark' ? 'bg-zinc-800' : 'bg-slate-200'}`} />
        <div className={`h-3 w-1/2 rounded-full ${theme === 'dark' ? 'bg-zinc-800' : 'bg-slate-100'}`} />
      </div>
    </div>
  );
};

const PlacesScreen: React.FC<{ city?: City }> = ({ city }) => {
  usePublicMetrics()
  const { t, i18n } = useTranslation('common');
  const { theme } = useTheme();
  const navigate = useNavigate();

  const region = city && cityCopy(city, i18n.language);
  useSEO({
    title: region?.title ?? t('places_seo_title', { ns: 'landing' }),
    description: region?.description ?? t('nearby_detail', { ns: 'landing' }),
    keywords: 'LGBTQ+ places, gay bars, queer friendly cafes, LGBTQ friendly venues, gay clubs near me',
    canonical: city ? cityPath(city) : '/places',
    type: 'website',
  });

  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [viewMode, selectView] = useState<'grid' | 'map'>('grid');
  const [mapOpened, setMapOpened] = useState(false);
  const setViewMode = useCallback((mode: 'grid' | 'map') => {
    if (mode === 'map') setMapOpened(true);
    selectView(mode);
  }, []);
  const [places, setPlaces] = useState<Place[]>([]);
  const [cursor, setCursor] = useState<CursorType>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [location, setLocation] = useState(city ?? defaultArea);
  const [position, setPosition] = useState<[number, number] | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState(false);
  const generation = useRef(0);
  const locationRequest = useRef(0);

  const fetchNearbyPlaces = useCallback(
    async (
      { center, reset = false }:
        { center: { latitude: number; longitude: number }; reset?: boolean }
    ) => {
      const isAppend = !reset;

      if (isAppend && (loadingMore || loadingInitial)) return;
      const request = ++generation.current;

      if (isAppend) {
        setLoadingMore(true);
      } else {
        setLoadingInitial(true);
        setLoadingMore(false);
      }
      setError(null);

      const cursorToUse = reset ? null : cursor;

      try {
        const response = (await api.fetchNearbyPlaces(
          center.latitude,
          center.longitude,
          cursorToUse?.next || null,
          cursorToUse?.distance ? String(cursorToUse.distance) : null,
          DEFAULT_LIMIT
        )) as any;

        if (generation.current !== request) return;
        if (Array.isArray(response?.places)) {
          setPlaces((prev: Place[]) => {
            if (reset) return response.places;
            const existingIds = new Set(prev.map(p => p.public_id));
            const newPlaces = response.places.filter((p: Place) => !existingIds.has(p.public_id));
            return [...prev, ...newPlaces];
          });

          if (response.cursor && response.cursor.next) {
            setCursor({
              next: response.cursor.next,
              distance: response.cursor.distance || null
            });
          } else {
            setCursor(null);
          }
        } else {
          setCursor(null);
          throw new Error(response?.error || t('places.no_places'));
        }
      } catch (err: any) {
        if (generation.current !== request) return;
        setError(err.message || t('places.no_places'));
        setCursor(null);
      } finally {
        if (generation.current === request) {
          setLoadingMore(false);
          setLoadingInitial(false);
        }
      }
    },
    [cursor, loadingInitial, loadingMore, t]
  );

  const handleInitialFetch = useCallback(() => {
    void fetchNearbyPlaces({ center: location, reset: true });
  }, [fetchNearbyPlaces, location]);

  // Browsing the public directory must not prompt for location on entry.
  useEffect(() => {
    void fetchNearbyPlaces({ center: city ?? defaultArea, reset: true });
    return () => { generation.current++; locationRequest.current++; };
  }, []);

  const locate = () => {
    if (locating) return;
    setLocationError(false);
    if (!navigator.geolocation) {
      setLocationError(true);
      return;
    }
    const request = ++locationRequest.current;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (request !== locationRequest.current) return;
      const center = { latitude: coords.latitude, longitude: coords.longitude };
      setLocating(false);
      setPosition([coords.latitude, coords.longitude]);
      setLocation(center);
      setSelectedCategory('all');
      setCursor(null);
      void fetchNearbyPlaces({ center, reset: true });
    }, () => {
      if (request !== locationRequest.current) return;
      setLocating(false);
      setLocationError(true);
    }, { timeout: 10000, enableHighAccuracy: false });
  };

  const categories = useMemo<string[]>(() => {
    const allHashtags = places.flatMap((p: Place) => (
      Array.isArray(p.hashtags)
        ? p.hashtags.map((h: any) => h.tag).filter(Boolean)
        : []
    ));
    const uniqueHashtags = [...new Set(allHashtags.map((tag: any) => String(tag)))];
    return ['all', ...uniqueHashtags.slice(0, 10)];
  }, [places]);

  const filteredPlaces = useMemo(() => {
    return places.filter((place: Place) => {
      const tags = Array.isArray(place.hashtags) ? place.hashtags : [];
      if (selectedCategory !== 'all' && !tags.some((h: any) => h.tag === selectedCategory)) {
        return false;
      }
      if (deferredSearchQuery.trim()) {
        const info = placeDetails(place, i18n.language);
        const query = deferredSearchQuery.trim().toLocaleLowerCase(i18n.language);
        return [info.title, info.locationText, info.description, info.address].some(value =>
          value.toLocaleLowerCase(i18n.language).includes(query));
      }
      return true;
    });
  }, [places, selectedCategory, deferredSearchQuery, i18n.language]);

  useEffect(() => {
    const handleSearchQuery = (event: Event) => {
      const query = (event as CustomEvent<{ query?: string }>).detail?.query ?? '';
      setSearchQuery(query);
    };

    window.addEventListener('cv:places-search-query', handleSearchQuery);
    return () => {
      window.removeEventListener('cv:places-search-query', handleSearchQuery);
    };
  }, []);

  useEffect(() => {
    if (selectedCategory !== 'all' && !categories.includes(selectedCategory)) {
      setSelectedCategory('all');
    }
  }, [categories, selectedCategory]);

  const publishPlacesControlsState = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('cv:places-controls-state', {
      detail: {
        viewMode,
        selectedCategory,
        categories,
        resultCount: filteredPlaces.length,
        isLoading: loadingInitial,
      },
    }));
  }, [categories, filteredPlaces.length, loadingInitial, selectedCategory, viewMode]);

  useEffect(() => {
    publishPlacesControlsState();
  }, [publishPlacesControlsState]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    return () => {
      window.dispatchEvent(new CustomEvent('cv:places-controls-state', { detail: null }));
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleControlsRequest = () => {
      publishPlacesControlsState();
    };

    window.addEventListener('cv:places-controls-request', handleControlsRequest);
    return () => {
      window.removeEventListener('cv:places-controls-request', handleControlsRequest);
    };
  }, [publishPlacesControlsState]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleViewMode = (event: Event) => {
      const mode = (event as CustomEvent<{ viewMode?: 'grid' | 'map' }>).detail?.viewMode;
      if (mode === 'grid' || mode === 'map') {
        startTransition(() => setViewMode(mode));
      }
    };

    const handleCategory = (event: Event) => {
      const category = (event as CustomEvent<{ category?: string }>).detail?.category;
      if (category) {
        startTransition(() => setSelectedCategory(category));
      }
    };

    const handleRefresh = () => {
      handleInitialFetch();
    };

    window.addEventListener('cv:places-set-view-mode', handleViewMode);
    window.addEventListener('cv:places-set-category', handleCategory);
    window.addEventListener('cv:places-refresh', handleRefresh);

    return () => {
      window.removeEventListener('cv:places-set-view-mode', handleViewMode);
      window.removeEventListener('cv:places-set-category', handleCategory);
      window.removeEventListener('cv:places-refresh', handleRefresh);
    };
  }, [handleInitialFetch, setViewMode]);

  const observerTarget = useRef<HTMLDivElement>(null);
  const cursorRef = useRef(cursor);
  const loadingMoreRef = useRef(loadingMore);
  const locationRef = useRef(location);
  const lastMapCenterRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const isRequestPendingRef = useRef(false);

  useEffect(() => { cursorRef.current = cursor; }, [cursor]);
  useEffect(() => { loadingMoreRef.current = loadingMore; }, [loadingMore]);
  useEffect(() => {
    locationRef.current = location;
    if (location) {
      lastMapCenterRef.current = location;
    }
  }, [location]);

  const loadMore = useCallback(async () => {
    if (isRequestPendingRef.current || !cursorRef.current || !locationRef.current) return;

    isRequestPendingRef.current = true;
    await fetchNearbyPlaces({ center: locationRef.current });

    // Add a small delay to prevent immediate re-trigger by observer
    setTimeout(() => {
      isRequestPendingRef.current = false;
    }, 500);
  }, [fetchNearbyPlaces]);

  useEffect(() => {
    const target = observerTarget.current;
    if (!target || viewMode === 'map') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && cursorRef.current && !loadingMoreRef.current && !isRequestPendingRef.current) {
          loadMore();
        }
      },
      { threshold: 0.1, rootMargin: '200px' }
    );

    observer.observe(target);

    return () => {
      observer.unobserve(target);
    };
  }, [loadMore, viewMode]);

  const handleMapMove = useCallback((lat: number, lng: number) => {
    if (viewMode !== 'map') return;
    const newLoc = { latitude: lat, longitude: lng };
    const lastCenter = lastMapCenterRef.current;
    const hasCenterChanged = !lastCenter
      || Math.abs(lastCenter.latitude - newLoc.latitude) > 0.0001
      || Math.abs(lastCenter.longitude - newLoc.longitude) > 0.0001;
    if (!hasCenterChanged) {
      return;
    }
    lastMapCenterRef.current = newLoc;
    locationRef.current = newLoc;
    // When moving the map, we treat it as a "load more" or "discovery" in the new area.
    // We don't reset the list to allow the user to see all items they've found.
    fetchNearbyPlaces({ center: newLoc });
  }, [fetchNearbyPlaces, viewMode]);

  const renderGrid = () => (
    <div className="space-y-4 pb-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-2 lg:gap-5">
        {filteredPlaces.map(place => (
          <PlaceCard
            key={place.public_id}
            place={place}
            selected={false}
            className="h-full"
          />
        ))}
      </div>
      <div ref={observerTarget} className="h-10 w-full flex items-center justify-center">
        {loadingMore && (
          <div className="flex items-center justify-center gap-2 text-sm p-4">
            <Loader className="w-5 h-5 animate-spin" />
            <span>{t('places.loading_more')}</span>
          </div>
        )}
      </div>
    </div>
  );

  const getPlaceMarkerId = useCallback((place: Place): string => place.public_id, []);
  const getPlaceMarkerContent = useCallback((place: Place): GameMarkerContent => {
    const { image, title } = placeDetails(place, i18n.language);
    return {
      imageUrl: image || generatePlaceImage(place.public_id),
      label: title || t('places.details_title'),
      variant: 'pokestop',
    };
  }, [i18n.language, t]);
  const handlePlaceMarkerClick = useCallback((place: Place) => {
    navigate(`/places/${place.public_id}`, { state: { place } });
  }, [navigate]);

  const initialMapCenter = useMemo<[number, number]>(() => {
    if (mapOpened && !position && !city) {
      for (const place of filteredPlaces) {
        const point = placeCoordinates(place);
        if (point) return point;
      }
    }
    return [location.latitude, location.longitude];
  }, [mapOpened, position, city, filteredPlaces, location]);

  const renderContent = () => {
    if (loadingInitial && places.length === 0) {
      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-2 lg:gap-5">
          {Array.from({ length: 9 }).map((_, i) => (
            <PlaceCardSkeleton key={i} />
          ))}
        </div>
      );
    }

    // Show full-page error ONLY for fatal issues (API errors, etc.)
    if (error) {
      return (
        <div className={`rounded-2xl p-8 mt-8 border text-center max-w-xl mx-auto relative z-10 ${theme === 'dark' ? 'cv-card-surface-solid border-white/10' : 'bg-white border-gray-200/50'
          }`}>
          <div className="relative">
            <div className={`mx-auto w-16 h-16 rounded-2xl flex items-center justify-center mb-6 ${theme === 'dark' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-black'
              }`}>
              <MapPin className="w-8 h-8" />
            </div>
            <h2 className={`text-xl font-bold mb-2 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>
              {(t('places.error_title') || 'Oops! Something went wrong')}
            </h2>
            <p className={`text-sm mb-8 leading-relaxed ${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>
              {error}
            </p>
            <button
              type="button"
              onClick={handleInitialFetch}
              className={`w-full flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-bold transition-all active:scale-[0.98] ${theme === 'dark' ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'
                }`}
            >
              <RefreshCw className="w-4 h-4" />
              {t('places.retry') || 'Tekrar Dene'}
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {filteredPlaces.length === 0 && !loadingInitial ? (
          <AnimatedEmptyState title={t('places.no_places_found_title')} description={t('places.no_places_found_subtitle')} />
        ) : (
          viewMode === 'grid' && renderGrid()
        )}
      </div>
    );
  };

  const isDark = theme === 'dark';

  return (
    <div className="relative h-full w-full overflow-hidden">
      <h1 className="sr-only">{region?.title ?? t('app.nav.places')}</h1>
      {/* Keep the camera position after the first map visit. Hidden controls
          must not capture keyboard, mouse or touch input on the grid. */}
      {mapOpened && (!loadingInitial || places.length > 0 || city || position) && (
        <div inert={viewMode !== 'map'} className={viewMode === 'map'
          ? 'fixed inset-0 z-0 xl:absolute'
          : 'absolute inset-0 z-0 invisible pointer-events-none'}>
          <div className="absolute inset-0">
            <GameMap
              key={position ? 'located' : 'default'}
              locations={filteredPlaces}
              getMarkerId={getPlaceMarkerId}
              getMarkerCoords={placeCoordinates}
              getMarkerContent={getPlaceMarkerContent}
              onMarkerClick={handlePlaceMarkerClick}
              onMapMoveEnd={handleMapMove}
              playerPosition={position}
              initialCenter={initialMapCenter}
              filteredPoint={filteredPlaces.length === 1 && (selectedCategory !== 'all' || deferredSearchQuery.trim())
                ? placeCoordinates(filteredPlaces[0]) : null}
            />
          </div>
        </div>
      )}

      {/* Scrollable overlay — always the same structure */}
      <div className={`relative z-10 h-full skyline-page-scroll ${
        viewMode === 'map' ? 'overflow-hidden pointer-events-none' : 'overflow-y-auto'
      }`}>
        <div className={`flex flex-col px-1 md:px-2 ${
          viewMode === 'map' ? 'pointer-events-none min-h-full' : 'min-h-full'
        }`}>

        <div className="pointer-events-auto z-50 mx-auto w-full min-w-0 max-w-7xl">
          <section className="relative">

            {/* ── View Mode Bar ──────────────────────────────────────────────── */}
            <div className="cv-tab-bar cv-tab-bar--top -mx-1 md:-mx-2">
              {/* View switcher */}
              <ViewTabs items={[
 { id: 'grid', label: t('nearby.view_grid'), icon: <Grid /> },
 { id: 'map', label: t('nearby.view_map'), icon: <MapIcon /> },
]} activeId={viewMode} onSelect={id => setViewMode(id as 'grid' | 'map')} label={t('app.nav.places')} />
            </div>

            {viewMode === 'grid' && <div className="px-2 pt-2">
              {city && region && !position && <>
                <h2 className="font-medium text-[1.176rem]">{region.title}</h2>
                <p className="text-[.882rem] text-[var(--cv-neutral-2)]">{region.description}</p>
                <div className="flex flex-wrap gap-x-4">
                  {city.examples.map(place => <Link className="inline-flex min-h-11 items-center text-[var(--color-brand)]" key={place.id} to={'/places/' + place.id}>{place.name}</Link>)}
                </div>
              </>}
              <nav className="flex max-w-full gap-4 overflow-x-auto whitespace-nowrap text-[.882rem]" aria-label={t('app.nav.places')}>
                {city && <Link className="inline-flex min-h-11 items-center" to="/places">{t('app.nav.places')}</Link>}
                {cities.filter(item => item !== city).map(item => <Link key={item.slug} className="inline-flex min-h-11 items-center text-[var(--color-brand)]" to={cityPath(item)}>{item.name}</Link>)}
              </nav>
            </div>}
            <div className="flex items-center gap-2 px-1 pt-3 md:px-2">
              <SearchField className="flex-1" value={searchQuery} onChange={setSearchQuery}
                label={t('places.search_placeholder')} />
              <button type="button" className="cv-icon-button shrink-0" disabled={locating}
                onClick={locate} aria-label={t('auth.allow_location')} title={t('auth.allow_location')}>
                {locating ? <Loader className="motion-safe:animate-spin" /> : <LocateFixed />}
              </button>
            </div>
            {locationError && <p role="status" className="cv-card-surface-solid px-3 py-2 text-[0.882rem]">
              {t('places.location_permission_error')}
            </p>}
            <div className="flex min-h-[44px] items-center gap-2 px-1 pb-3 pt-3 md:px-2">
              <span className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[var(--color-brand-light-solid)] px-3.5 text-[0.765rem] font-semibold text-[var(--color-brand)]">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                {filteredPlaces.length}
              </span>
              {/* ── Category Tags (sayaç ile yenile arasında, ortada) ── */}
              {categories.length > 1 && (
                <div
                  className={`flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar ${
                    viewMode === 'map'
                      ? isDark
                        ? 'rounded-full border border-white/8 bg-black/40 px-2 py-1 backdrop-blur-2xl'
                        : 'rounded-full border border-white/60 bg-white/75 px-2 py-1 backdrop-blur-2xl shadow-sm'
                      : ''
                  }`}
                >
                  {categories.map((cat: any) => {
                    const isAll = cat === 'all';
                    const isSelected = selectedCategory === cat;
                    const label = isAll ? (t('places.all_categories') || 'Tümü') : `#${cat}`;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => startTransition(() => setSelectedCategory(cat))}
                        aria-pressed={isSelected}
                        className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-[0.765rem] font-semibold transition-colors ${isSelected
                          ? 'bg-[var(--color-brand)] text-white'
                          : 'bg-[var(--cv-surface-3)] text-[var(--cv-neutral-2)] hover:bg-[var(--cv-surface-3-hover)]'
                          }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={handleInitialFetch}
                disabled={loadingInitial}
                aria-label={t('places.retry')}
                title={t('places.retry')}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--cv-surface-3)] text-[var(--cv-neutral-1)] transition-all hover:bg-[var(--cv-surface-3-hover)] disabled:cursor-default disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loadingInitial && places.length === 0 ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </section>
        </div>

        {/* Content Area */}
        {viewMode !== 'map' && (
          <div className="pointer-events-auto mx-auto w-full max-w-7xl px-0 pt-2 md:px-1">
            {renderContent()}
          </div>
        )}

        {/* Spacer so the overlay div has height in map mode */}
        {viewMode === 'map' && <div className="flex-1" />}
      </div>
    </div>
    </div>
  );
};

export default PlacesScreen;
