import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { WasteReportRecord } from '../types';

export interface MapCoordinates {
  lat: number;
  lng: number;
}

export interface MapFocusCommand {
  lat: number;
  lng: number;
  zoom?: number;
  nonce: number;
}

interface WasteWatchMapProps {
  reports: WasteReportRecord[];
  selectedReportId: string | null;
  onSelectReport: (reportId: string | null) => void;
  selectedLocation: MapCoordinates | null;
  onSelectCoordinates: (coords: MapCoordinates) => void;
  focusCommand: MapFocusCommand | null;
}

export function isValidCoordinates(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function normalizeLongitude(lng: number): number {
  const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 && lng > 0 ? 180 : wrapped;
}

export function formatReportTimestamp(createdAt: unknown): string {
  if (!createdAt) return 'Just now';
  try {
    if (typeof createdAt === 'object' && createdAt !== null) {
      const ts = createdAt as {
        toDate?: () => Date;
        seconds?: number;
      };
      if (typeof ts.toDate === 'function') {
        return ts.toDate().toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });
      }
      if (typeof ts.seconds === 'number' && Number.isFinite(ts.seconds)) {
        return new Date(ts.seconds * 1000).toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });
      }
    }
    if (typeof createdAt === 'string' || typeof createdAt === 'number') {
      const parsed = new Date(createdAt);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });
      }
    }
  } catch {
    // Fall through
  }
  return 'Date unavailable';
}

function createPinIcon(options: {
  fill: string;
  stroke: string;
  size?: number;
  ring?: boolean;
  label?: string;
}): L.DivIcon {
  const size = options.size ?? 30;
  const height = Math.round(size * 1.3);
  const ringMarkup = options.ring
    ? `<circle cx="16" cy="15" r="14" fill="none" stroke="${options.fill}" stroke-opacity="0.32" stroke-width="4" />`
    : '';

  const html = `
    <div style="width:${size}px;height:${height}px;display:flex;align-items:center;justify-content:center;" ${
    options.label ? `aria-label="${options.label.replace(/"/g, '&quot;')}"` : ''
  }>
      <svg viewBox="0 0 32 42" width="${size}" height="${height}" xmlns="http://www.w3.org/2000/svg" style="overflow:visible;filter:drop-shadow(0 2px 4px rgba(11,25,44,0.32));">
        ${ringMarkup}
        <path d="M16 1C8.268 1 2 7.268 2 15c0 10.125 12.18 23.62 13.09 24.61a1.25 1.25 0 0 0 1.82 0C17.82 38.62 30 25.125 30 15 30 7.268 23.732 1 16 1Z" fill="${options.fill}" stroke="${options.stroke}" stroke-width="2" />
        <circle cx="16" cy="15" r="5" fill="#FFFFFF" />
      </svg>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'wastewatch-svg-marker',
    iconSize: [size, height],
    iconAnchor: [size / 2, height - 2],
    popupAnchor: [0, -(height - 6)],
  });
}

function buildReportPopupElement(report: WasteReportRecord): HTMLElement {
  const root = document.createElement('div');
  root.className = 'wastewatch-popup';
  root.style.fontFamily = 'var(--font-sans, system-ui, sans-serif)';
  root.style.color = '#0B192C';
  root.style.maxWidth = '250px';
  root.style.lineHeight = '1.4';

  const metaRow = document.createElement('div');
  metaRow.style.display = 'flex';
  metaRow.style.flexWrap = 'wrap';
  metaRow.style.gap = '4px';
  metaRow.style.marginBottom = '6px';
  metaRow.style.fontSize = '11px';
  metaRow.style.fontFamily = 'var(--font-mono, monospace)';

  const catSpan = document.createElement('span');
  catSpan.textContent = report.category || 'Uncategorized';
  catSpan.style.color = '#047857';
  catSpan.style.fontWeight = '600';
  metaRow.appendChild(catSpan);

  const sep = document.createElement('span');
  sep.textContent = '·';
  sep.style.color = '#64748B';
  metaRow.appendChild(sep);

  const statusSpan = document.createElement('span');
  statusSpan.textContent = report.status || 'Reported';
  statusSpan.style.color = report.status === 'Resolved' ? '#047857' : '#0B192C';
  statusSpan.style.fontWeight = '600';
  metaRow.appendChild(statusSpan);

  root.appendChild(metaRow);

  const titleEl = document.createElement('div');
  titleEl.textContent = report.title || 'Untitled Observation';
  titleEl.style.fontWeight = '700';
  titleEl.style.fontSize = '14px';
  titleEl.style.marginBottom = '4px';
  titleEl.style.color = '#0B192C';
  root.appendChild(titleEl);

  const dateRow = document.createElement('div');
  dateRow.textContent = `${formatReportTimestamp(report.createdAt)} · Severity: ${report.severity || 'Moderate'}`;
  dateRow.style.fontSize = '11px';
  dateRow.style.color = '#64748B';
  dateRow.style.marginBottom = '6px';
  root.appendChild(dateRow);

  if (
    typeof report.photoDataUrl === 'string' &&
    (report.photoDataUrl.startsWith('data:image/') ||
      report.photoDataUrl.startsWith('https://'))
  ) {
    const imgWrap = document.createElement('div');
    imgWrap.style.marginBottom = '8px';
    imgWrap.style.borderRadius = '6px';
    imgWrap.style.overflow = 'hidden';
    imgWrap.style.border = '1px solid #E2E8F0';
    imgWrap.style.maxHeight = '120px';

    const img = document.createElement('img');
    img.src = report.photoDataUrl;
    img.alt = report.title || 'Waste report photograph';
    img.style.width = '100%';
    img.style.height = '112px';
    img.style.objectFit = 'cover';
    img.style.display = 'block';
    imgWrap.appendChild(img);
    root.appendChild(imgWrap);
  }

  const descEl = document.createElement('p');
  descEl.textContent = report.description || 'No description provided.';
  descEl.style.fontSize = '12px';
  descEl.style.color = '#334155';
  descEl.style.margin = '0 0 6px 0';
  descEl.style.maxHeight = '80px';
  descEl.style.overflowY = 'auto';
  root.appendChild(descEl);

  const locEl = document.createElement('div');
  locEl.textContent = `${report.locationLabel || 'Pinned coordinate'} (${report.lat.toFixed(4)}, ${report.lng.toFixed(4)})`;
  locEl.style.fontSize = '11px';
  locEl.style.color = '#475569';
  locEl.style.paddingTop = '6px';
  locEl.style.borderTop = '1px solid #E2E8F0';
  root.appendChild(locEl);

  return root;
}

export const WasteWatchMap: React.FC<WasteWatchMapProps> = ({
  reports,
  selectedReportId,
  onSelectReport,
  selectedLocation,
  onSelectCoordinates,
  focusCommand,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const reportLayerRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const draftMarkerRef = useRef<L.Marker | null>(null);
  const hasAutoFittedRef = useRef(false);

  const onSelectCoordinatesRef = useRef(onSelectCoordinates);
  const onSelectReportRef = useRef(onSelectReport);
  onSelectCoordinatesRef.current = onSelectCoordinates;
  onSelectReportRef.current = onSelectReport;

  const [tileWarning, setTileWarning] = useState(false);

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [20, 0],
      zoom: 2,
      minZoom: 2,
      maxZoom: 19,
      zoomControl: true,
      scrollWheelZoom: true,
      touchZoom: true,
      dragging: true,
      doubleClickZoom: true,
      worldCopyJump: true,
    });

    let tileErrorCount = 0;
    const tileLayer = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
        subdomains: ['a', 'b', 'c'],
        maxZoom: 19,
        crossOrigin: true,
      }
    );

    tileLayer.on('tileerror', () => {
      tileErrorCount += 1;
      if (tileErrorCount >= 4) {
        setTileWarning(true);
      }
    });

    tileLayer.on('tileload', () => {
      tileErrorCount = 0;
      setTileWarning(false);
    });

    tileLayer.addTo(map);

    const reportLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    reportLayerRef.current = reportLayer;

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const nextLat = Number(ev.latlng.lat.toFixed(5));
      const nextLng = Number(normalizeLongitude(ev.latlng.lng).toFixed(5));
      onSelectCoordinatesRef.current({ lat: nextLat, lng: nextLng });
    });

    const invalidate = () => {
      map.invalidateSize({ animate: false });
    };

    const rafId = requestAnimationFrame(invalidate);
    const timeoutId = window.setTimeout(invalidate, 180);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        invalidate();
      });
      observer.observe(el);
    }
    window.addEventListener('orientationchange', invalidate);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      if (observer) observer.disconnect();
      window.removeEventListener('orientationchange', invalidate);
      map.remove();
      mapRef.current = null;
      reportLayerRef.current = null;
      draftMarkerRef.current = null;
      markersByIdRef.current.clear();
      hasAutoFittedRef.current = false;
    };
  }, []);

  // Sync draft / selected location marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!selectedLocation || !isValidCoordinates(selectedLocation.lat, selectedLocation.lng)) {
      if (draftMarkerRef.current) {
        draftMarkerRef.current.remove();
        draftMarkerRef.current = null;
      }
      return;
    }

    const pos: L.LatLngExpression = [selectedLocation.lat, selectedLocation.lng];
    if (!draftMarkerRef.current) {
      const icon = createPinIcon({
        fill: '#10B981',
        stroke: '#0B192C',
        size: 32,
        ring: true,
        label: 'Selected report location',
      });
      const marker = L.marker(pos, {
        icon,
        draggable: true,
        zIndexOffset: 900,
      }).addTo(map);

      marker.bindTooltip('Selected Report Location (drag or click map to adjust)', {
        direction: 'top',
        offset: [0, -30],
      });

      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        onSelectCoordinatesRef.current({
          lat: Number(ll.lat.toFixed(5)),
          lng: Number(normalizeLongitude(ll.lng).toFixed(5)),
        });
      });

      draftMarkerRef.current = marker;
    } else {
      draftMarkerRef.current.setLatLng(pos);
    }
  }, [selectedLocation]);

  // Sync existing submitted report markers
  useEffect(() => {
    const map = mapRef.current;
    const layer = reportLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markersByIdRef.current.clear();

    const validReports = reports.filter((r) => isValidCoordinates(r.lat, r.lng));

    for (const rep of validReports) {
      const isSelected = selectedReportId === rep.id;
      const pinColor =
        rep.status === 'Resolved'
          ? '#059669'
          : rep.severity === 'High'
          ? '#DC2626'
          : rep.severity === 'Moderate'
          ? '#D97706'
          : '#0B192C';

      const marker = L.marker([rep.lat, rep.lng], {
        icon: createPinIcon({
          fill: pinColor,
          stroke: '#FFFFFF',
          size: isSelected ? 34 : 28,
          ring: isSelected,
          label: rep.title,
        }),
        zIndexOffset: isSelected ? 700 : 200,
      });

      marker.bindPopup(() => buildReportPopupElement(rep), {
        maxWidth: 270,
        minWidth: 200,
        autoPan: true,
        autoPanPadding: [24, 24],
      });

      marker.on('click', () => {
        onSelectReportRef.current(rep.id);
      });

      marker.addTo(layer);
      markersByIdRef.current.set(rep.id, marker);

      if (isSelected) {
        marker.openPopup();
      }
    }

    if (!hasAutoFittedRef.current && validReports.length > 0 && !selectedLocation) {
      hasAutoFittedRef.current = true;
      if (validReports.length === 1) {
        map.setView([validReports[0].lat, validReports[0].lng], 13);
      } else {
        const bounds = L.latLngBounds(
          validReports.map((r) => [r.lat, r.lng] as [number, number])
        );
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
      }
    }
  }, [reports, selectedReportId, selectedLocation]);

  // Execute explicit center/pan focus commands (GPS location, clicked feed report, etc.)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCommand) return;
    if (!isValidCoordinates(focusCommand.lat, focusCommand.lng)) return;

    map.flyTo([focusCommand.lat, focusCommand.lng], focusCommand.zoom ?? 14, {
      duration: 0.65,
    });
  }, [focusCommand]);

  const handleFitMarkers = () => {
    const map = mapRef.current;
    if (!map) return;
    const valid = reports.filter((r) => isValidCoordinates(r.lat, r.lng));
    if (valid.length === 0) {
      if (selectedLocation && isValidCoordinates(selectedLocation.lat, selectedLocation.lng)) {
        map.flyTo([selectedLocation.lat, selectedLocation.lng], 14, { duration: 0.5 });
      } else {
        map.flyTo([20, 0], 2, { duration: 0.5 });
      }
      return;
    }
    if (valid.length === 1) {
      map.flyTo([valid[0].lat, valid[0].lng], 13, { duration: 0.5 });
      return;
    }
    const bounds = L.latLngBounds(
      valid.map((r) => [r.lat, r.lng] as [number, number])
    );
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
  };

  return (
    <div className="relative w-full h-[340px] sm:h-[420px] lg:h-[460px] min-h-[320px] bg-slate-100">
      <div
        ref={containerRef}
        className="w-full h-full z-0"
        aria-label="WasteWatch interactive OpenStreetMap"
      />

      {reports.length > 0 && (
        <button
          type="button"
          onClick={handleFitMarkers}
          className="absolute top-3 right-3 z-[400] px-2.5 py-1.5 text-[11px] font-semibold bg-white/95 hover:bg-emerald-50 text-[#0B192C] border border-slate-300 rounded-md shadow-sm transition-colors cursor-pointer"
        >
          Fit Markers
        </button>
      )}

      {tileWarning && (
        <div className="absolute bottom-8 left-3 right-3 sm:right-auto sm:max-w-sm z-[400] px-3 py-2 rounded-lg bg-amber-50/95 border border-amber-300 text-[11px] text-amber-900 shadow-sm">
          OpenStreetMap map tiles are currently slow or unreachable from this network. Coordinates and report markers still work normally.
        </div>
      )}
    </div>
  );
};
