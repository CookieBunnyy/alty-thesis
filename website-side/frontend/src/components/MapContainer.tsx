import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Circle, GeoJSON, MapContainer, TileLayer, Marker, Popup, Polygon, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { ChevronLeft, ExternalLink, Layers, LoaderCircle, LocateFixed, Lock, LogIn, Mail, MapPinOff, MessageSquareText, Minus, Phone, Plus, Satellite, Users, X } from 'lucide-react';
import type { MapProps, NearbyAgent, NearbyEstablishmentsMap, RouteOption, TrafficLevel } from '../types';
import { PHILIPPINES_BOUNDS, circleBounds, groupIntoAreas, type MapArea } from '@/lib/mapAreas';
import { CallButton } from '@/components/CallButton';
import { SignInToContact } from './SignInToContact';
import { RatingSummary } from './Stars';
import { publicUrl } from '../config';
import { formatKm, formatMinutes, trafficTileUrl } from '@/lib/mapApi';
import { isAvailable } from '@/lib/properties';

import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { lotAreaShort } from '@/lib/area';
import type { Property } from '../types';
import { lotAreaLong } from '@/lib/area';
import { SATELLITE_ATTRIBUTION, SATELLITE_MAX_ZOOM, SATELLITE_TILES, STREET_TILES, type Basemap } from '@/lib/mapTiles';
import { LOT_STYLE, formatLength, measure, toLatLngs } from '@/lib/lotGeometry';

const DefaultIcon = L.icon({
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});
L.Marker.prototype.options.icon = DefaultIcon;

// Leaflet finishes a zoom animation on a timer; if the map was removed in
// the meantime (navigating away mid-zoom) its pane is gone and Leaflet
// throws "_leaflet_pos". Skip that callback on a removed map.
type ZoomEndPatch = { _onZoomTransitionEnd: () => void; _mapPane?: HTMLElement };
const mapProto = L.Map.prototype as unknown as ZoomEndPatch;
const onZoomTransitionEnd = mapProto._onZoomTransitionEnd;
mapProto._onZoomTransitionEnd = function (this: ZoomEndPatch) {
  if (this._mapPane) onZoomTransitionEnd.call(this);
};

const EMOJI_META: Record<string, string> = {
  hospitals: '🏥',
  malls: '🛍️',
  markets: '🛒',
  parks: '🌳',
  schools: '🎓',
  transit: '🚆',
};

const CATEGORY_LABELS: Record<string, string> = {
  hospitals: 'Hospital / Medical',
  malls: 'Shopping Mall',
  markets: 'Supermarket / Market',
  parks: 'Park / Recreation',
  schools: 'School / University',
  transit: 'Transit Station',
};

const HOUSE_SVG =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3 2 11h3v9h5v-6h4v6h5v-9h3z"/></svg>';

const DEFAULT_CENTER: [number, number] = [14.5995, 120.9842]; // Metro Manila

const SHOW_MAP_ATTRIBUTION = true;

// Congested stretches reported by the live-traffic provider, drawn over the route.
const TRAFFIC_COLORS: Record<TrafficLevel, string> = {
  slow: '#F5A623',
  moderate: '#F07C1B',
  heavy: '#D0021B',
  closed: '#7A0B0B',
};
const TRAFFIC_LABELS: Record<TrafficLevel, string> = {
  slow: 'Slow traffic',
  moderate: 'Moderate traffic',
  heavy: 'Heavy traffic',
  closed: 'Road closed / stopped',
};

const shortPrice = (value: number | null | undefined) => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return '—';
  if (amount >= 1_000_000) return `₱${(amount / 1_000_000).toFixed(amount >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (amount >= 1_000) return `₱${Math.round(amount / 1_000)}K`;
  return `₱${amount.toLocaleString()}`;
};

// Property pin: a price chip, highlighted when selected (styles in index.css).
const propertyPin = (price: number, selected: boolean, status?: string) => {
  const state = String(status ?? 'AVAILABLE').toUpperCase();
  const tag = state === 'AVAILABLE' ? '' : `<em class="ab-pin-status">${state === 'SOLD' ? 'Sold' : 'Reserved'}</em>`;
  return L.divIcon({
    className: 'ab-pin ab-pin-wrap',
    html: `<div class="ab-price-pin${selected ? ' is-selected' : ''}${tag ? ' is-unavailable' : ''}">${HOUSE_SVG}<span>${shortPrice(price)}</span>${tag}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -30],
  });
};

const placePin = (emoji: string) =>
  L.divIcon({
    className: 'ab-pin',
    html: `<div class="ab-place-pin"><span>${emoji}</span></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 40],
    popupAnchor: [0, -38],
  });
const WorkplaceIcon = placePin('🏢');

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

// An unlocked area on the shaded map: its name and how many properties it has.
const areaPin = (area: MapArea) =>
  L.divIcon({
    className: 'ab-pin ab-pin-wrap',
    html: `<div class="ab-area-pin"><b>${area.properties.length}</b><span>${escapeHtml(area.name)}</span></div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('') || '?';

// A nearby seller: initials in a round badge, with the distance on its corner.
const sellerPin = (agent: NearbyAgent) =>
  L.divIcon({
    className: 'ab-pin ab-pin-wrap',
    html: `<div class="ab-seller-pin${agent.assigned ? ' is-assigned' : ''}">${escapeHtml(initials(agent.full_name))}${
      agent.straight_line_km != null ? `<em>${agent.straight_line_km.toFixed(1)}km</em>` : ''
    }</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -40],
  });

const LOCKED_CENTER: [number, number] = [12.3, 122.3]; // the whole Philippines
const MeIcon = L.divIcon({ className: '', html: '<div class="ab-me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

const propertyCover = (property: { photos?: string[]; media?: string[] }) =>
  property.photos?.[0] ?? (property.media?.[0] ? publicUrl(property.media[0]) : null);

const createCustomEmojiIcon = (emoji: string) =>
  L.divIcon({
    className: 'custom-establishment-pin',
    html: `<div style="
      background-color: var(--color-ab-card-2);
      border: 2px solid var(--color-ab-border-strong);
      border-radius: 50%;
      width: 30px;
      height: 30px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 16px;
      box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    ">${emoji}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Keep Leaflet's size in sync with its container (panels open/close). */
const MapResizer: React.FC = () => {
  const map = useMap();
  useEffect(() => {
    map.attributionControl?.setPosition('topleft');
    map.attributionControl?.setPrefix(false);
    map.attributionControl?.addAttribution(
      'Administrative boundaries &copy; <a href="https://www.geoboundaries.org">geoBoundaries</a>, source: NAMRIA / PSA / OCHA Philippines (CC BY 3.0 IGO)',
    );
    const container = map.getContainer();
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => map.invalidateSize());
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      // Leaving the page mid-animation would otherwise make Leaflet touch
      // removed panes ("_leaflet_pos" errors). The map may already be
      // removed by react-leaflet at this point; then there's nothing to stop.
      try {
        map.stop();
      } catch {
        /* already removed */
      }
    };
  }, [map]);
  return null;
};

/** Keep the locked map focused on the Philippines at every viewport size. */
const PhilippinesBoundsGuard: React.FC = () => {
  const map = useMap();
  useEffect(() => {
    const bounds = L.latLngBounds(PHILIPPINES_BOUNDS);
    const constrainView = () => {
      const minZoom = map.getBoundsZoom(bounds, false, L.point(16, 16));
      map.setMinZoom(minZoom);
      if (map.getZoom() < minZoom) map.setZoom(minZoom, { animate: false });
      map.panInsideBounds(bounds, { animate: false });
    };
    constrainView();
    map.on('resize', constrainView);
    return () => {
      map.off('resize', constrainView);
    };
  }, [map]);
  return null;
};

/** Camera: fit the selected route, else fly to the focused point / property. */
const CameraController: React.FC<{
  route: RouteOption | null;
  target: { lat: number; lng: number; zoom?: number } | null;
  bottomInset: number;
}> = ({ route, target, bottomInset }) => {
  const map = useMap();
  const routeKey = route ? `${route.id}:${route.geometry.length}:${route.distance_m}` : null;
  useEffect(() => {
    if (!route || route.geometry.length < 2) return;
    map.fitBounds(L.latLngBounds(route.geometry), {
      paddingTopLeft: [40, 90],
      paddingBottomRight: [40, 40 + bottomInset],
      maxZoom: 16,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, routeKey]);
  const targetKey = target ? `${target.lat},${target.lng},${target.zoom ?? ''}` : null;
  useEffect(() => {
    if (!target || route) return;
    map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), target.zoom ?? 14), { duration: 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, targetKey]);
  return null;
};

/** Lot outlines: red polygons following each mapped boundary. The selected
 *  lot is drawn strongest, with its side lengths when zoomed in; others show
 *  from street level (zoom 15) and select their property when clicked. */
const LotBoundaries: React.FC<{
  properties: Property[];
  selected: Property | null;
  hoveredPropertyId: Property["listing_id"] | null;
  onSelect: (property: Property) => void;
}> = ({ properties, selected, hoveredPropertyId, onSelect }) => {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useEffect(() => {
    const updateZoom = () => setZoom(map.getZoom());
    map.on("zoomend", updateZoom);
    return () => { map.off("zoomend", updateZoom); };
  }, [map]);
  const activeId = selected?.listing_id ?? hoveredPropertyId;
  const lots = properties.filter((p) => p.boundary && p.listing_id === activeId);
  return (
    <>
      {lots.map((property) => {
        const isSelected = selected?.listing_id === property.listing_id;
        const boundary = property.boundary!;
        const measured = property.boundary_measurements ?? measure(boundary);
        const points = toLatLngs(boundary);
        return (
          <React.Fragment key={`lot-${property.listing_id}`}>
            <Polygon
              positions={points}
              pathOptions={{ ...LOT_STYLE, weight: isSelected ? 3 : 2, fillOpacity: isSelected ? 0.12 : 0.06 }}
              eventHandlers={{ click: () => onSelect(property) }}
            >
              <Tooltip sticky>
                <div className="text-xs">
                  <p className="font-bold">{property.title}</p>
                  <p>Lot area (mapped): {lotAreaLong(measured.area_sqm)}</p>
                  <p>Perimeter: {formatLength(measured.perimeter_m)}</p>
                </div>
              </Tooltip>
            </Polygon>
            {isSelected && zoom >= 17 && points.map((point, i) => {
              const next = points[(i + 1) % points.length];
              return (
                <Marker
                  key={`side-${i}`}
                  position={[(point[0] + next[0]) / 2, (point[1] + next[1]) / 2]}
                  interactive={false}
                  icon={L.divIcon({ className: 'lot-side-label', html: `<span>${formatLength(measured.sides_m[i] ?? 0)}</span>`, iconSize: [0, 0] })}
                />
              );
            })}
          </React.Fragment>
        );
      })}
    </>
  );
};

/** Frame a selected property's whole lot (instead of only its pin). */
const FitLot: React.FC<{ property: Property | null; paused: boolean; bottomInset: number }> = ({ property, paused, bottomInset }) => {
  const map = useMap();
  const key = property?.boundary ? `${property.listing_id}:${JSON.stringify(property.boundary.coordinates[0][0])}` : null;
  useEffect(() => {
    if (!key || paused || !property?.boundary) return;
    map.flyToBounds(L.latLngBounds(toLatLngs(property.boundary)), {
      paddingTopLeft: [40, 90], paddingBottomRight: [70, 40 + bottomInset], maxZoom: 18, duration: 0.6,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
};

/** The north-west and south-east corners of a circle (for framing it). */
const radiusBounds = (center: { lat: number; lng: number }, km: number): [number, number][] => {
  const dLat = km / 111.32;
  const dLng = km / (111.32 * Math.cos((center.lat * Math.PI) / 180));
  return [[center.lat + dLat, center.lng - dLng], [center.lat - dLat, center.lng + dLng]];
};

/** Frame every listed property whenever the result set changes (initial load,
 *  filters, assistant recommendations), unless a property is selected. */
const FitToProperties: React.FC<{ points: [number, number][]; paused: boolean; topInset: number; bottomInset: number }> = ({
  points,
  paused,
  topInset,
  bottomInset,
}) => {
  const map = useMap();
  const key = points.map(([lat, lng]) => `${lat.toFixed(5)},${lng.toFixed(5)}`).sort().join('|');
  useEffect(() => {
    if (paused || points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 15);
      return;
    }
    map.fitBounds(L.latLngBounds(points), {
      paddingTopLeft: [30, topInset],
      paddingBottomRight: [70, 30 + bottomInset],
      maxZoom: 15,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
};

/** Frame the nearby-sellers radius once the sellers have loaded. */
const FitSellers: React.FC<{ center: { lat: number; lng: number }; radiusM: number; bottomInset: number }> = ({ center, radiusM, bottomInset }) => {
  const map = useMap();
  const key = `${center.lat},${center.lng},${Math.round(radiusM)}`;
  useEffect(() => {
    map.fitBounds(L.latLngBounds(circleBounds(center, radiusM)), {
      paddingTopLeft: [30, 90],
      paddingBottomRight: [70, 30 + bottomInset],
      maxZoom: 15,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
};

/** A seller pin's card: distance, rating, and how to reach them. */
const SellerCard: React.FC<{ agent: NearbyAgent; returnTo: string }> = ({ agent, returnTo }) => {
  const action =
    'inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-ab-border bg-ab-card px-2.5 text-xs font-semibold text-ab-text transition hover:bg-ab-hover';
  return (
    <div className="w-[230px] space-y-1.5">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-ab-text">
        {agent.full_name}
        {agent.assigned && (
          <span className="rounded-full bg-ab-accent-soft px-2 py-0.5 text-[10px] font-semibold text-ab-accent">Handles this property</span>
        )}
      </p>
      <RatingSummary rating={agent.client_rating} count={agent.review_count} compact />
      <p className="text-xs tabular-nums text-ab-muted">
        {agent.road_distance_km != null && agent.travel_time_min != null ? (
          <>
            <strong className="text-ab-text">{agent.road_distance_km.toFixed(1)} km by road</strong> · ~{Math.max(1, agent.travel_time_min)} min by car
          </>
        ) : agent.straight_line_km != null ? (
          <>{agent.straight_line_km.toFixed(1)} km from the property (straight-line)</>
        ) : null}
      </p>
      {agent.agent_location && <p className="text-[11px] text-ab-faint">Based in {agent.agent_location}</p>}
      <div className="flex flex-wrap gap-1.5 pt-1">
        {agent.contact_requires_sign_in && agent.has_phone && (
          <SignInToContact compact returnTo={returnTo}>
            <LogIn className="h-3.5 w-3.5 text-ab-accent" /> Sign in to call or text
          </SignInToContact>
        )}
        {agent.phone_number && (
          <>
            <CallButton phone={agent.phone_number} name={agent.full_name} className={action}>
              <Phone className="h-3.5 w-3.5 text-ab-accent" /> Call
            </CallButton>
            <CallButton kind="text" phone={agent.phone_number} name={agent.full_name} className={action}>
              <MessageSquareText className="h-3.5 w-3.5 text-ab-accent" /> Text
            </CallButton>
          </>
        )}
        {agent.email && (
          <a href={`mailto:${agent.email}`} className={action}>
            <Mail className="h-3.5 w-3.5 text-ab-accent" /> Email
          </a>
        )}
        {!agent.has_phone && !agent.email && <span className="text-[11px] text-ab-faint">No mobile number on file yet.</span>}
        <a href={`/agents/${encodeURIComponent(agent.agent_id)}`} target="_blank" rel="noreferrer" className={action}>
          Profile <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
};

const PickHandler: React.FC<{ active: boolean; onPick?: (point: { lat: number; lng: number }) => void }> = ({
  active,
  onPick,
}) => {
  const map = useMap();
  useEffect(() => {
    map.getContainer().style.cursor = active ? 'crosshair' : '';
  }, [map, active]);
  useMapEvents({
    click: (event) => {
      if (active && onPick) onPick({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
};

const controlButton =
  'flex h-11 w-11 items-center justify-center rounded-xl border shadow-md transition active:scale-95 focus-visible:outline-2 focus-visible:outline-ab-accent';
// On: filled lime with dark ink (like the selected chips); off: plain card.
const controlState = (active: boolean) =>
  active
    ? 'border-ab-accent bg-ab-accent text-ab-ink shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-ab-accent)_30%,transparent)] hover:bg-ab-accent-hover'
    : 'border-ab-border bg-ab-card text-ab-text hover:bg-ab-hover';
const zoomButton =
  'flex h-11 w-11 items-center justify-center text-ab-text transition hover:bg-ab-hover active:bg-ab-accent active:text-ab-ink';

/** Floating controls rendered inside the map (clicks don't reach the map). */
const MapControls: React.FC<{
  onLocate?: () => void;
  onToggleTraffic?: () => void;
  showTraffic: boolean;
  trafficAvailable: boolean;
  onClearNearby?: () => void;
  hasSelection: boolean;
  located: boolean;
  top: number;
  legend?: React.ReactNode;
  basemap: Basemap;
  onToggleBasemap: () => void;
}> = ({ onLocate, onToggleTraffic, showTraffic, trafficAvailable, onClearNearby, hasSelection, located, top, legend, basemap, onToggleBasemap }) => {
  const map = useMap();
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    L.DomEvent.disableClickPropagation(ref.current);
    L.DomEvent.disableScrollPropagation(ref.current);
  }, []);
  return (
    <div ref={ref} style={{ top }} className="absolute right-3 z-[1000] flex flex-col items-end gap-2">
      <div className="flex flex-col overflow-hidden rounded-xl border border-ab-border bg-ab-card shadow-md">
        <button type="button" onClick={() => map.zoomIn()} className={zoomButton} aria-label="Zoom in">
          <Plus className="h-5 w-5" />
        </button>
        <span className="h-px bg-ab-border" />
        <button type="button" onClick={() => map.zoomOut()} className={zoomButton} aria-label="Zoom out">
          <Minus className="h-5 w-5" />
        </button>
      </div>
      {onLocate && (
        <button
          type="button"
          onClick={onLocate}
          aria-pressed={located}
          className={`${controlButton} ${controlState(located)}`}
          aria-label="Show my location"
          title={located ? 'Showing your location — click to re-center' : 'Show my location'}
        >
          <LocateFixed className="h-5 w-5" />
        </button>
      )}
      <button
        type="button"
        onClick={onToggleBasemap}
        aria-pressed={basemap === 'satellite'}
        aria-label="Satellite view"
        title={basemap === 'satellite' ? 'Back to the street map' : 'Satellite view (see lot boundaries on the ground)'}
        className={`${controlButton} ${controlState(basemap === 'satellite')}`}
      >
        <Satellite className="h-5 w-5" />
      </button>
      {onToggleTraffic && (
        <button
          type="button"
          onClick={onToggleTraffic}
          aria-pressed={showTraffic}
          aria-label="Traffic layer"
          title={trafficAvailable ? 'Show live traffic' : 'Live traffic data is not available'}
          className={`${controlButton} ${controlState(showTraffic)}`}
        >
          <Layers className="h-5 w-5" />
        </button>
      )}
      {hasSelection && onClearNearby && (
        <button
          type="button"
          onClick={onClearNearby}
          aria-label="Clear selection"
          title="Deselect the property: hides its nearby places and commute route"
          className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-ab-border bg-ab-card px-3 text-xs font-semibold text-ab-text shadow-md transition hover:bg-ab-hover hover:text-ab-danger active:scale-95"
        >
          <MapPinOff className="h-4 w-4" /> <span className="hidden sm:inline">Clear selection</span>
        </button>
      )}
      {legend}
    </div>
  );
};

export const PropertyMap: React.FC<MapProps> = ({
  properties,
  selectedProperty,
  workplaceLocation,
  workplaceRadiusKm = null,
  onSelectProperty,
  onClearNearby,
  theme,
  commute,
  routeSelection,
  onSelectRoute,
  showTraffic = false,
  trafficAvailable = false,
  trafficLegend = [],
  onToggleTraffic,
  currentPosition,
  onLocate,
  isPickingLocation = false,
  onPickLocation,
  focusPoint,
  bottomInset = 0,
  controlsTop = 12,
  showClearInControls = true,
  legendInControls = false,
  lockToAreas = false,
  overlayTop,
  sellers = null,
  onCloseSellers,
}) => {
  const availableProperties = useMemo(() => properties.filter(isAvailable), [properties]);
  const validProperties = availableProperties.filter((p) => p.lat !== null && p.lng !== null);
  const [initialCenter] = useState<[number, number]>(() =>
    lockToAreas
      ? LOCKED_CENTER
      : validProperties[0]?.lat != null && validProperties[0]?.lng != null
        ? [validProperties[0].lat, validProperties[0].lng]
        : DEFAULT_CENTER,
  );

  // Locked map: only the areas with Abellar listings are lit; a visitor
  // chooses one to see its property pins (selecting a property opens its area).
  const areas = useMemo(
    () => (lockToAreas ? groupIntoAreas(availableProperties) : []),
    [availableProperties, lockToAreas],
  );
  const coverageBounds = useMemo(() => {
    const points = lockToAreas
      ? areas.flatMap((area) => area.bounds)
      : availableProperties.filter((property) => property.lat != null && property.lng != null)
          .map((property) => [property.lat!, property.lng!] as [number, number]);
    if (!points.length) return null;
    if (points.length === 1) return L.latLngBounds(circleBounds({ lat: points[0][0], lng: points[0][1] }, 15_000)).pad(0.1);
    return L.latLngBounds(points).pad(0.25);
  }, [areas, availableProperties, lockToAreas]);
  const [hoveredPropertyId, setHoveredPropertyId] = useState<Property["listing_id"] | null>(null);
  const [chosenAreaId, setChosenAreaId] = useState<string | null>(null);
  const selectedArea = selectedProperty
    ? areas.find((area) => area.properties.some((p) => p.listing_id === selectedProperty.listing_id)) ?? null
    : null;
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (selectedArea && selectedArea.id !== openedFor) {
    setOpenedFor(selectedArea.id);
    setChosenAreaId(selectedArea.id);
  }
  const chosenArea = areas.find((area) => area.id === chosenAreaId) ?? null;
  const activeArea = selectedArea ?? chosenArea;
  const shownProperties = !lockToAreas ? validProperties : activeArea ? activeArea.properties : [];
  const openArea = (area: MapArea) => {
    setChosenAreaId(area.id);
    setOpenedFor(area.id);
    // A property in another area is deselected (that also ends its seller search).
    if (selectedProperty && !area.properties.some((p) => p.listing_id === selectedProperty.listing_id)) onClearNearby?.();
  };
  const showAllAreas = () => {
    setChosenAreaId(null);
    setOpenedFor(null);
    onCloseSellers?.();
    if (selectedProperty) onClearNearby?.();
  };

  // Nearby sellers: pins for the agents with a map location, inside a circle
  // just large enough to hold them.
  const sellerCenter =
    sellers?.property.lat != null && sellers.property.lng != null ? { lat: sellers.property.lat, lng: sellers.property.lng } : null;
  const sellerAgents = sellers?.status === 'ready' ? sellers.result?.agents ?? [] : [];
  const mappedSellers = sellerAgents.filter((agent) => agent.lat != null && agent.lng != null);
  const sellerRadiusM =
    Math.max(1, ...mappedSellers.map((agent) => agent.straight_line_km ?? 0)) * 1000 * 1.08;
  const sellersReturnTo = sellers ? `/map?property=${encodeURIComponent(String(sellers.property.listing_id))}&sellers=1` : '/map';
  const areaColor = theme === 'dark' ? '#C7F000' : '#5E7E00';

  let selectedNearby: NearbyEstablishmentsMap = {};
  if (selectedProperty?.nearby_establishments) {
    const raw = selectedProperty.nearby_establishments;
    if (typeof raw === 'string') {
      try {
        selectedNearby = JSON.parse(raw);
      } catch {
        selectedNearby = {};
      }
    } else if (typeof raw === 'object') {
      selectedNearby = raw;
    }
  }

  // Road-following routes from the routing provider (never a straight line).
  const modeResult = routeSelection && commute ? commute.modes[routeSelection.mode] : null;
  const routes = modeResult?.status === 'ok' ? modeResult.routes : [];
  const activeRoute = routes.find((route) => route.id === routeSelection?.routeId) ?? routes[0] ?? null;
  const isWalking = routeSelection?.mode === 'walking';

  // Route colours follow the theme; read after the theme attribute changes.
  const colors = useMemo(
    () => ({
      route: cssVar('--color-ab-route') || '#C7F000',
      casing: cssVar('--color-ab-route-casing') || '#0B0F10',
      alt: cssVar('--color-ab-route-alt') || '#6E7872',
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [theme],
  );

  const focusTarget =
    focusPoint ??
    (selectedProperty?.lat != null && selectedProperty?.lng != null && !selectedProperty.boundary
      ? { lat: selectedProperty.lat, lng: selectedProperty.lng, zoom: 15 }
      : null);
  const [basemap, setBasemap] = useState<Basemap>('map');

  // Live-traffic key: beside the map controls on desktop, bottom-left on phones.
  const trafficLegendCard =
    showTraffic && trafficAvailable && trafficLegend.length ? (
      <div className="rounded-xl border border-ab-border bg-ab-card px-3 py-2 text-[11px] text-ab-muted shadow-md">
        <p className="mb-1 font-semibold text-ab-text">Live traffic</p>
        {trafficLegend.map((item) => (
          <p key={item.level} className="flex items-center gap-1.5">
            <span className="h-1.5 w-5 rounded-full" style={{ background: item.color }} /> {item.label}
          </p>
        ))}
      </div>
    ) : null;

  return (
    <div className="relative h-full min-h-[300px] w-full">
      {!legendInControls && trafficLegendCard ? (
        <div className="absolute bottom-9 left-3 z-[1000]">{trafficLegendCard}</div>
      ) : null}
      {basemap === 'satellite' && (
        <p className="pointer-events-none absolute bottom-1 left-2 z-[1000] rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white/90">{SATELLITE_ATTRIBUTION}</p>
      )}
      {selectedProperty?.boundary && basemap === 'map' && (
        <button
          type="button"
          onClick={() => setBasemap('satellite')}
          style={{ bottom: 12 + bottomInset }}
          className="absolute left-3 z-[1000] inline-flex items-center gap-1.5 rounded-full border border-ab-border bg-ab-card px-3 py-1.5 text-xs font-semibold text-ab-text shadow-md hover:bg-ab-hover"
        >
          <Satellite className="h-3.5 w-3.5 text-ab-accent" /> View lot on satellite
        </button>
      )}
      {(lockToAreas || sellers) && !isPickingLocation && (
        <div
          style={{ top: overlayTop ?? controlsTop }}
          className="pointer-events-none absolute left-3 right-16 z-[1000] flex flex-col items-center gap-2"
        >
          {lockToAreas && !activeArea && areas.length > 0 && (
            <p className="flex max-w-full items-center gap-2 rounded-full bg-ab-text px-4 py-2 text-xs font-semibold text-ab-bg shadow-lg sm:text-sm">
              <Lock className="h-4 w-4 shrink-0 text-ab-accent" /> Choose a highlighted area to see its properties
            </p>
          )}
          {lockToAreas && areas.length === 0 && (
            <p className="max-w-full rounded-full bg-ab-text px-4 py-2 text-xs font-semibold text-ab-bg shadow-lg sm:text-sm">
              No properties match. Clear the filters to light up Abellar's areas.
            </p>
          )}
          {lockToAreas && activeArea && (
            <div className="pointer-events-auto flex max-w-full items-center gap-1 rounded-full border border-ab-border bg-ab-card py-1 pl-1 pr-3 text-xs shadow-md">
              {areas.length > 1 && (
                <button
                  type="button"
                  onClick={showAllAreas}
                  className="inline-flex min-h-8 items-center gap-1 rounded-full bg-ab-hover px-2.5 font-semibold text-ab-text transition hover:bg-ab-accent hover:text-ab-ink"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> All areas
                </button>
              )}
              <span className="truncate pl-1.5 font-semibold text-ab-text">{activeArea.name}</span>
              <span className="shrink-0 text-ab-muted">
                · {activeArea.properties.length} {activeArea.properties.length === 1 ? 'property' : 'properties'}
              </span>
            </div>
          )}
          {sellers && (
            <div
              role="status"
              className="pointer-events-auto flex max-w-full items-center gap-2 rounded-2xl border border-[#2E7CF6]/50 bg-ab-card py-1.5 pl-3 pr-1.5 text-xs shadow-md"
            >
              {sellers.status === 'loading' ? (
                <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-[#2E7CF6]" />
              ) : (
                <Users className="h-4 w-4 shrink-0 text-[#2E7CF6]" />
              )}
              <span className="min-w-0 text-ab-text">
                {sellers.status === 'loading' && 'Searching for sellers near this property…'}
                {sellers.status === 'error' && (sellers.error || "Couldn't load the nearby sellers.")}
                {sellers.status === 'ready' &&
                  (mappedSellers.length === 0
                    ? sellerCenter
                      ? 'No sellers with a map location near this property yet.'
                      : "This property isn't on the map yet."
                    : (
                      <>
                        <strong>{mappedSellers.length} nearby {mappedSellers.length === 1 ? 'seller' : 'sellers'}</strong> within{' '}
                        {(sellerRadiusM / 1000).toFixed(1)} km. Tap a pin to contact.
                        {sellerAgents.length > mappedSellers.length && (
                          <span className="text-ab-muted"> ({sellerAgents.length - mappedSellers.length} more without a map location)</span>
                        )}
                      </>
                    ))}
              </span>
              <button
                type="button"
                onClick={onCloseSellers}
                aria-label="Hide nearby sellers"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ab-muted transition hover:bg-ab-hover hover:text-ab-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}
      {isPickingLocation && (
        <div className="pointer-events-none absolute inset-x-0 top-20 z-[1000] flex justify-center px-4">
          <p className="rounded-full bg-ab-text px-4 py-2 text-sm font-semibold text-ab-bg shadow-lg">
            Tap the map to place your workplace
          </p>
        </div>
      )}

      <MapContainer
        center={initialCenter}
        zoom={lockToAreas ? 6 : 13}
        minZoom={lockToAreas ? 5 : undefined}
        zoomSnap={lockToAreas ? 0.25 : 1}
        zoomControl={false}
        attributionControl={SHOW_MAP_ATTRIBUTION}
        className="z-0 h-full w-full rounded-xl"
        {...(lockToAreas
          ? { maxBounds: PHILIPPINES_BOUNDS, maxBoundsViscosity: 1 }
          : coverageBounds
            ? { maxBounds: coverageBounds, maxBoundsViscosity: 0.9 }
            : {})}
      >
        {/* OpenStreetMap tiles; darkened in CSS (.ab-dark-tiles) for the dark
            theme, shown as-is for the light theme. Keyed so the class swaps. */}
        {basemap === 'satellite' ? (
          <TileLayer key="satellite" url={SATELLITE_TILES} maxNativeZoom={SATELLITE_MAX_ZOOM} maxZoom={20} />
        ) : (
          <TileLayer
            key={theme}
            attribution={SHOW_MAP_ATTRIBUTION ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' : ''}
            url={STREET_TILES}
            className={theme === 'dark' ? 'ab-dark-tiles' : ''}
          />
        )}
        {showTraffic && trafficAvailable && (
          <TileLayer
            key={`traffic-${theme}`}
            url={trafficTileUrl(theme)}
            opacity={0.9}
            zIndex={5}
            attribution={SHOW_MAP_ATTRIBUTION ? 'Traffic &copy; TomTom' : ''}
          />
        )}

        <MapResizer />
        {lockToAreas && <PhilippinesBoundsGuard />}
        <MapControls
          onLocate={onLocate}
          onToggleTraffic={onToggleTraffic}
          showTraffic={showTraffic}
          trafficAvailable={trafficAvailable}
          onClearNearby={onClearNearby}
          hasSelection={showClearInControls && Boolean(selectedProperty)}
          legend={legendInControls ? trafficLegendCard : null}
          located={Boolean(currentPosition)}
          top={controlsTop}
          basemap={basemap}
          onToggleBasemap={() => setBasemap((value) => (value === 'satellite' ? 'map' : 'satellite'))}
        />
        <LotBoundaries properties={shownProperties} selected={selectedProperty} hoveredPropertyId={hoveredPropertyId} onSelect={onSelectProperty} />
        <FitLot property={selectedProperty} paused={Boolean(activeRoute)} bottomInset={bottomInset} />
        <CameraController route={activeRoute} target={focusTarget} bottomInset={bottomInset} />
        <FitToProperties
          points={[
            ...(lockToAreas
              ? (activeArea ? [activeArea] : areas).flatMap((area) => area.bounds)
              : validProperties.map((p) => [p.lat!, p.lng!] as [number, number])),
            // With a radius, frame the whole circle around the workplace too.
            ...(workplaceLocation && workplaceRadiusKm ? radiusBounds(workplaceLocation, workplaceRadiusKm) : []),
          ]}
          paused={Boolean(selectedProperty)}
          topInset={80}
          bottomInset={bottomInset}
        />
        {sellers?.status === 'ready' && sellerCenter && mappedSellers.length > 0 && (
          <FitSellers center={sellerCenter} radiusM={sellerRadiusM} bottomInset={bottomInset} />
        )}
        <PickHandler active={isPickingLocation} onPick={onPickLocation} />

        {/* 0. Locked map: dim the basemap, then reveal real administrative shapes. */}
        {lockToAreas && (
          <Polygon
            key="area-shade"
            positions={[[[-85, -180], [85, -180], [85, 180], [-85, 180]]]}
            interactive={false}
            pathOptions={{ stroke: false, fillColor: '#000', fillOpacity: theme === 'dark' ? 0.6 : 0.5 }}
          />
        )}
        {areas.map((area) => {
          const isOpen = area.id === activeArea?.id;
          return (
            <React.Fragment key={area.id}>
              <GeoJSON
                data={area.boundary}
                style={{
                  color: areaColor,
                  weight: isOpen ? 3 : 2,
                  fillColor: areaColor,
                  fillOpacity: isOpen ? 0.12 : 0.24,
                }}
                eventHandlers={{ click: () => openArea(area) }}
              />
              {!isOpen && !mappedSellers.length && (
                <Marker
                  position={[area.center.lat, area.center.lng]}
                  icon={areaPin(area)}
                  title={`${area.name}: ${area.properties.length} ${area.properties.length === 1 ? 'property' : 'properties'}`}
                  zIndexOffset={500}
                  eventHandlers={{ click: () => openArea(area) }}
                />
              )}
            </React.Fragment>
          );
        })}

        {/* Nearby sellers: the radius around the property and a pin per seller */}
        {sellerCenter && mappedSellers.length > 0 && (
          <Circle
            center={[sellerCenter.lat, sellerCenter.lng]}
            radius={sellerRadiusM}
            interactive={false}
            pathOptions={{ color: '#2E7CF6', weight: 2, dashArray: '6 6', fillColor: '#2E7CF6', fillOpacity: 0.06 }}
          />
        )}
        {mappedSellers.map((agent) => (
          <Marker
            key={`seller-${agent.agent_id}`}
            position={[agent.lat!, agent.lng!]}
            icon={sellerPin(agent)}
            title={agent.full_name}
            zIndexOffset={agent.assigned ? 1200 : 1100}
          >
            <Popup minWidth={230} autoPanPaddingTopLeft={[20, (overlayTop ?? controlsTop) + 110]}>
              <SellerCard agent={agent} returnTo={sellersReturnTo} />
            </Popup>
          </Marker>
        ))}

        {/* 1. Alternative routes (click to select), then the active route */}
        {routes
          .filter((route) => route !== activeRoute)
          .map((route) => (
            <Polyline
              key={`alt-${routeSelection?.mode}-${route.id}`}
              positions={route.geometry}
              pathOptions={{ color: colors.alt, weight: 6, opacity: 0.75, lineCap: 'round', lineJoin: 'round' }}
              eventHandlers={{ click: () => onSelectRoute?.(route.id) }}
            >
              <Popup>
                <p className="text-xs font-semibold text-ab-text">
                  Route {route.id}: {formatKm(route.distance_m)} · {formatMinutes(route.duration_s)}
                </p>
              </Popup>
            </Polyline>
          ))}
        {activeRoute && (
          <>
            <Polyline
              key={`casing-${routeSelection?.mode}-${activeRoute.id}-${theme}`}
              positions={activeRoute.geometry}
              pathOptions={{ color: colors.casing, weight: 10, opacity: 0.9, lineCap: 'round', lineJoin: 'round' }}
              interactive={false}
            />
            <Polyline
              key={`route-${routeSelection?.mode}-${activeRoute.id}-${theme}`}
              positions={activeRoute.geometry}
              pathOptions={{
                color: colors.route,
                weight: 6,
                opacity: 1,
                lineCap: 'round',
                lineJoin: 'round',
                dashArray: isWalking ? '1 10' : undefined,
              }}
            >
              <Popup>
                <p className="text-xs font-semibold text-ab-text">
                  {modeResult?.label}: {formatKm(activeRoute.distance_m)} · {formatMinutes(activeRoute.duration_s)}
                </p>
                <p className="text-[11px] text-ab-muted">Road route from your workplace</p>
              </Popup>
            </Polyline>
          </>
        )}

        {/* Live congestion along the active route (provider data only) */}
        {activeRoute?.traffic?.segments.map((segment) => (
          <Polyline
            key={`jam-${routeSelection?.mode}-${activeRoute.id}-${segment.start}-${segment.end}`}
            positions={activeRoute.geometry.slice(segment.start, segment.end + 1)}
            pathOptions={{ color: TRAFFIC_COLORS[segment.level], weight: 6, opacity: 1, lineCap: 'round', lineJoin: 'round' }}
          >
            <Popup>
              <p className="text-xs font-semibold text-ab-text">{TRAFFIC_LABELS[segment.level]}</p>
              <p className="text-[11px] text-ab-muted">
                {segment.delay_s >= 60 ? `+${formatMinutes(segment.delay_s)} delay` : 'Under a minute of delay'}
                {segment.speed_kmh != null ? ` · ~${Math.round(segment.speed_kmh)} km/h` : ''}
              </p>
            </Popup>
          </Polyline>
        ))}

        {/* 2. Property pins */}
        {shownProperties.map((prop) => {
          const cover = propertyCover(prop);
          const isSelected = selectedProperty?.listing_id === prop.listing_id;
          return (
            <Marker
              key={`${prop.listing_id}-${isSelected}`}
              position={[prop.lat!, prop.lng!]}
              icon={propertyPin(prop.price_total, isSelected, prop.status)}
              zIndexOffset={isSelected ? 1000 : 0}
              title={prop.title}
              eventHandlers={{
                click: () => onSelectProperty(prop),
                mouseover: () => setHoveredPropertyId(prop.listing_id),
                mouseout: () => setHoveredPropertyId((id) => id === prop.listing_id ? null : id),
              }}
            >
              <Popup minWidth={230}>
                <div className="w-[230px] space-y-2">
                  {cover && <img src={cover} alt="" className="h-24 w-full rounded-lg object-cover" />}
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-base font-bold text-ab-accent">₱{Number(prop.price_total).toLocaleString()}</p>
                    <span className="rounded-full bg-ab-accent-soft px-2 py-0.5 text-[10px] font-bold uppercase text-ab-accent">
                      {prop.status ?? 'Available'}
                    </span>
                  </div>
                  <h4 className="text-sm font-semibold leading-snug text-ab-text">{prop.title}</h4>
                  <p className="text-xs text-ab-muted">{prop.village_name}</p>
                  <p className="text-[11px] text-ab-faint">
                    {prop.num_bedrooms ?? 0} beds · {prop.num_bathrooms ?? 0} baths
                    {lotAreaShort(prop.lot_area_sqm) ? ` · ${lotAreaShort(prop.lot_area_sqm)} lot` : ''}
                    {prop.category ? ` · ${prop.category}` : ''}
                  </p>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* 3. Workplace (route start), with the "near your workplace" radius */}
        {workplaceLocation && workplaceRadiusKm && (
          <Circle
            center={[workplaceLocation.lat, workplaceLocation.lng]}
            radius={workplaceRadiusKm * 1000}
            interactive={false}
            pathOptions={{ color: theme === 'dark' ? '#C7F000' : '#5E7E00', weight: 2, dashArray: '6 6', fillColor: theme === 'dark' ? '#C7F000' : '#5E7E00', fillOpacity: 0.07 }}
          />
        )}
        {workplaceLocation && (
          <Marker position={[workplaceLocation.lat, workplaceLocation.lng]} icon={WorkplaceIcon} zIndexOffset={900}>
            <Popup>
              <div className="p-1">
                <p className="text-xs font-bold text-ab-text">🏢 Workplace</p>
                <p className="text-[11px] text-ab-muted">{workplaceLocation.name}</p>
              </div>
            </Popup>
          </Marker>
        )}

        {/* 4. Current position (only after the user asks for it) */}
        {currentPosition && (
          <Marker position={[currentPosition.lat, currentPosition.lng]} icon={MeIcon} zIndexOffset={800}>
            <Popup>
              <p className="text-xs font-semibold text-ab-text">You are here</p>
            </Popup>
          </Marker>
        )}

        {/* 5. Establishment pins */}
        {selectedProperty?.lat &&
          selectedProperty?.lng &&
          Object.entries(selectedNearby).map(([category, items]) => {
            if (!Array.isArray(items)) return null;
            const emoji = EMOJI_META[category] || '📍';
            const categoryName = CATEGORY_LABELS[category] || category;
            const icon = createCustomEmojiIcon(emoji);

            return items.map((item, idx) => {
              // Only plot establishments with real coordinates; entries that
              // only have a distance stay in the property's Nearby list.
              if (item.lat == null || item.lng == null) return null;
              return (
                <Marker key={`establishment-${category}-${idx}`} position={[item.lat, item.lng]} icon={icon}>
                  <Popup>
                    <div className="min-w-[140px] p-1">
                      <span className="mb-1 inline-block rounded-full border border-ab-border bg-ab-card-2 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ab-muted">
                        {categoryName}
                      </span>
                      <p className="text-xs font-bold leading-tight text-ab-text">
                        {emoji} {item.name}
                      </p>
                      <p className="mt-1 text-[11px] text-ab-muted">
                        📍 <span className="font-medium text-ab-muted">{item.distance_km} km</span> away from property
                      </p>
                    </div>
                  </Popup>
                </Marker>
              );
            });
          })}
      </MapContainer>
    </div>
  );
};
