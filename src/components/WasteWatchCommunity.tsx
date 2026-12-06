import React, { useState, useMemo, useCallback, useRef } from 'react';
import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  MapPin,
  ThumbsUp,
  Trash2,
  LocateFixed,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Calendar,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  detectImageFormatFromBytes,
  isSupportedFileMetadata,
} from '../lib/imageProcessor';
import {
  WasteWatchMap,
  formatReportTimestamp,
  isValidCoordinates,
  type MapCoordinates,
  type MapFocusCommand,
} from './WasteWatchMap';
import type {
  ReportCategory,
  ReportSeverity,
  ReportStatus,
  WasteReportRecord,
} from '../types';

interface WasteWatchCommunityProps {
  user: User | null;
  isAdmin?: boolean;
  onSignIn: () => void;
  reports: WasteReportRecord[];
}

const REPORT_CATEGORIES: ReportCategory[] = [
  'Plastic Accumulation',
  'Illegal Dumping',
  'E-Waste Hazard',
  'Organic Overflow',
  'Waterway Litter',
  'Hazardous Material',
];

const REPORT_STATUSES: ReportStatus[] = [
  'Reported',
  'In Review',
  'Cleanup Scheduled',
  'Resolved',
];

const SEVERITIES: ReportSeverity[] = ['Low', 'Moderate', 'High'];

const MAX_REPORT_PHOTO_DATA_URL_CHARS = 210000;

async function compressPhotoForReport(file: File): Promise<string> {
  if (!isSupportedFileMetadata(file)) {
    throw new Error(
      'Unsupported image file. Please select a JPG, JPEG, JFIF, PNG, or WEBP photo.'
    );
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageFormatFromBytes(bytes);
  if (!detected) {
    throw new Error(
      'Selected file bytes do not match a valid JPEG, PNG, WEBP, or GIF image.'
    );
  }

  const decodeSource = async (): Promise<{
    width: number;
    height: number;
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
    cleanup: () => void;
  }> => {
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file, {
          imageOrientation: 'from-image',
        });
        return {
          width: bitmap.width,
          height: bitmap.height,
          draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
          cleanup: () => bitmap.close(),
        };
      } catch {
        // Fallback to HTMLImageElement
      }
    }
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        resolve({
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
          draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
          cleanup: () => URL.revokeObjectURL(url),
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read image file. Please select JPEG, PNG, or WEBP.'));
      };
      img.src = url;
    });
  };

  const source = await decodeSource();
  try {
    const dimSteps = [640, 480];
    const qualitySteps = [0.72, 0.56, 0.42];

    for (const maxDim of dimSteps) {
      let { width, height } = source;
      if (!width || !height) {
        throw new Error('Selected image has invalid dimensions.');
      }
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      source.draw(ctx, width, height);

      for (const quality of qualitySteps) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length <= MAX_REPORT_PHOTO_DATA_URL_CHARS) {
          return dataUrl;
        }
      }
    }

    throw new Error(
      'Compressed image still exceeds 200KB limit. Please select a smaller image.'
    );
  } finally {
    source.cleanup();
  }
}

export const WasteWatchCommunity: React.FC<WasteWatchCommunityProps> = ({
  user,
  isAdmin = false,
  onSignIn,
  reports,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'All' | ReportCategory>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | ReportStatus>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [focusCommand, setFocusCommand] = useState<MapFocusCommand | null>(null);
  const [votedReportIds, setVotedReportIds] = useState<Set<string>>(() => new Set());
  const [upvotingId, setUpvotingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Submission form state (coordinates remain unset until user clicks map, uses GPS, or enters manually)
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ReportCategory>('Plastic Accumulation');
  const [severity, setSeverity] = useState<ReportSeverity>('Moderate');
  const [locationLabel, setLocationLabel] = useState('');
  const [latInput, setLatInput] = useState<string>('');
  const [lngInput, setLngInput] = useState<string>('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState<{
    type: 'info' | 'error';
    text: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const submittingLockRef = useRef(false);
  const upvotingLockRef = useRef<Set<string>>(new Set());

  const selectedLocation = useMemo<MapCoordinates | null>(() => {
    if (latInput.trim() === '' || lngInput.trim() === '') return null;
    const parsedLat = Number(latInput);
    const parsedLng = Number(lngInput);
    if (!isValidCoordinates(parsedLat, parsedLng)) return null;
    return { lat: parsedLat, lng: parsedLng };
  }, [latInput, lngInput]);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (categoryFilter !== 'All' && r.category !== categoryFilter) return false;
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      if (
        searchQuery.trim() &&
        !`${r.title ?? ''} ${r.locationLabel ?? ''} ${r.description ?? ''}`
          .toLowerCase()
          .includes(searchQuery.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [reports, categoryFilter, statusFilter, searchQuery]);

  const triggerFocus = useCallback((coords: MapCoordinates, zoom = 14) => {
    setFocusCommand({
      lat: coords.lat,
      lng: coords.lng,
      zoom,
      nonce: Date.now() + Math.random(),
    });
  }, []);

  const handleMapSelectCoordinates = useCallback((coords: MapCoordinates) => {
    setLatInput(coords.lat.toFixed(5));
    setLngInput(coords.lng.toFixed(5));
    setFormError(null);
    setLocationMessage({
      type: 'info',
      text: `Selected map coordinates: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`,
    });
  }, []);

  const handleUseCurrentLocation = () => {
    setFormError(null);
    setLocationMessage(null);

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const msg =
        'Browser geolocation is unavailable here. Click directly on the map or enter coordinates manually.';
      setLocationMessage({ type: 'error', text: msg });
      setFormError(msg);
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const nextLat = Number(pos.coords.latitude.toFixed(5));
        const nextLng = Number(pos.coords.longitude.toFixed(5));
        if (!isValidCoordinates(nextLat, nextLng)) {
          setLocationMessage({
            type: 'error',
            text: 'Received invalid GPS coordinates. Please click the map to choose a location.',
          });
          return;
        }
        setLatInput(nextLat.toFixed(5));
        setLngInput(nextLng.toFixed(5));
        if (!locationLabel.trim()) {
          setLocationLabel(`GPS (${nextLat.toFixed(3)}, ${nextLng.toFixed(3)})`);
        }
        triggerFocus({ lat: nextLat, lng: nextLng }, 15);
        setLocationMessage({
          type: 'info',
          text: `Centered map on your current location (${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}).`,
        });
      },
      (geoErr) => {
        setLocating(false);
        let msg =
          'Unable to retrieve your location. Click directly on the map or enter coordinates manually.';
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          msg =
            'Location permission was denied. Allow browser location access or click directly on the map to pick a spot.';
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          msg =
            'Location information is currently unavailable on this device. Click directly on the map instead.';
        } else if (geoErr.code === geoErr.TIMEOUT) {
          msg =
            'Location request timed out. Try again or click directly on the map to set coordinates.';
        }
        setLocationMessage({ type: 'error', text: msg });
        setFormError(msg);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  };

  const handleSelectReportFromFeed = (rep: WasteReportRecord) => {
    setSelectedReportId(rep.id);
    if (isValidCoordinates(rep.lat, rep.lng)) {
      triggerFocus({ lat: rep.lat, lng: rep.lng }, 15);
    }
  };

  const handlePhotoUpload = async (file: File) => {
    setFormError(null);
    try {
      const compressed = await compressPhotoForReport(file);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Photo upload failed.');
    }
  };

  const handleCreateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingLockRef.current) return;
    if (!user) {
      onSignIn();
      return;
    }
    setFormError(null);
    setFormSuccess(null);

    const cleanTitle = title.trim();
    const cleanDesc = description.trim();
    const cleanLoc = locationLabel.trim();

    if (cleanTitle.length < 3) {
      setFormError('Title must be at least 3 characters.');
      return;
    }
    if (cleanDesc.length < 5) {
      setFormError('Description must be at least 5 characters.');
      return;
    }
    if (cleanLoc.length < 2) {
      setFormError('Please enter a location label or neighborhood name.');
      return;
    }
    if (!selectedLocation || !isValidCoordinates(selectedLocation.lat, selectedLocation.lng)) {
      setFormError(
        'Please select a valid location by clicking on the map, tapping "Use My Current Location", or entering latitude and longitude.'
      );
      return;
    }

    submittingLockRef.current = true;
    setSubmitting(true);
    try {
      await addDoc(collection(db, 'wasteReports'), {
        uid: user.uid,
        authorName: (user.displayName || 'Community Observer').slice(0, 80),
        title: cleanTitle.slice(0, 140),
        description: cleanDesc.slice(0, 1200),
        category,
        status: 'Reported',
        severity,
        locationLabel: cleanLoc.slice(0, 140),
        lat: selectedLocation.lat,
        lng: selectedLocation.lng,
        upvotes: 0,
        visibility: 'public',
        photoDataUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      triggerFocus(selectedLocation, 14);
      setTitle('');
      setDescription('');
      setLocationLabel('');
      setLatInput('');
      setLngInput('');
      setPhotoDataUrl('');
      setLocationMessage(null);
      setFormSuccess('Observation logged to the WasteWatch Community map.');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'wasteReports');
      } catch {
        setFormError(
          'Unable to publish observation. Verify your account email is verified and all fields are valid.'
        );
      }
    } finally {
      submittingLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleUpvote = async (rep: WasteReportRecord) => {
    if (!user) {
      onSignIn();
      return;
    }
    if (votedReportIds.has(rep.id) || upvotingLockRef.current.has(rep.id)) {
      return;
    }

    setActionError(null);
    upvotingLockRef.current.add(rep.id);
    setUpvotingId(rep.id);

    try {
      const voteRef = doc(db, 'wasteReports', rep.id, 'votes', user.uid);
      const existingVote = await getDoc(voteRef);
      if (existingVote.exists()) {
        setVotedReportIds((prev) => new Set(prev).add(rep.id));
        return;
      }

      const batch = writeBatch(db);
      batch.set(voteRef, {
        uid: user.uid,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'wasteReports', rep.id), {
        upvotes: rep.upvotes + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setVotedReportIds((prev) => new Set(prev).add(rep.id));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `wasteReports/${rep.id}`);
      } catch {
        setActionError('You have already confirmed this spot or lack permission to vote.');
      }
    } finally {
      upvotingLockRef.current.delete(rep.id);
      setUpvotingId(null);
    }
  };

  const handleUpdateStatus = async (rep: WasteReportRecord, nextStatus: ReportStatus) => {
    if (!user || !isAdmin) return;
    setActionError(null);
    try {
      await updateDoc(doc(db, 'wasteReports', rep.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `wasteReports/${rep.id}`);
      } catch {
        setActionError('Only verified moderators can update report moderation statuses.');
      }
    }
  };

  const handleDeleteReport = async (id: string) => {
    setActionError(null);
    try {
      await deleteDoc(doc(db, 'wasteReports', id));
      if (selectedReportId === id) setSelectedReportId(null);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `wasteReports/${id}`);
      } catch {
        setActionError('Unable to delete this report.');
      }
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="max-w-3xl mb-8">
        <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-2">
          Module 05 · Geotagged Citizen Environmental Reporting
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B192C] dark:text-white">
          WasteWatch Community
        </h1>
        <p className="mt-2.5 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          Document local waste accumulation, illegal dumping, and e-waste
          hazards on an interactive OpenStreetMap. Click anywhere on the map or
          use your current GPS location to set coordinates for a new report.
        </p>
      </div>

      {/* Filters Bar */}
      <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-4 mb-8 grid grid-cols-1 md:grid-cols-12 gap-3 items-center transition-colors">
        <div className="md:col-span-5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by neighborhood, title, or observation..."
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
          />
        </div>
        <div className="md:col-span-4">
          <select
            aria-label="Filter by waste category"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'All' | ReportCategory)
            }
            className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
          >
            <option value="All">All Categories</option>
            {REPORT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            aria-label="Filter by report status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'All' | ReportStatus)
            }
            className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
          >
            <option value="All">All Statuses</option>
            {REPORT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {actionError && (
        <div className="mb-6 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-900 dark:text-amber-200">
          {actionError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Interactive Map + Reports Feed */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl overflow-hidden transition-colors">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-[#1E3252] flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-mono text-slate-700 dark:text-slate-300 block">
                  Interactive WasteWatch Map · Click map to place pin
                </span>
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums font-semibold">
                  {filteredReports.filter((r) => isValidCoordinates(r.lat, r.lng)).length}{' '}
                  active report markers
                </span>
              </div>

              <button
                type="button"
                disabled={locating}
                onClick={handleUseCurrentLocation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0B192C] dark:bg-emerald-600 hover:bg-emerald-700 dark:hover:bg-emerald-500 disabled:opacity-60 text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {locating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="w-3.5 h-3.5" />
                )}
                {locating ? 'Locating...' : 'Use My Current Location'}
              </button>
            </div>

            <WasteWatchMap
              reports={filteredReports}
              selectedReportId={selectedReportId}
              onSelectReport={setSelectedReportId}
              selectedLocation={selectedLocation}
              onSelectCoordinates={handleMapSelectCoordinates}
              focusCommand={focusCommand}
            />

            {locationMessage && (
              <div
                className={`px-4 py-2.5 text-xs border-t flex items-center gap-2 ${
                  locationMessage.type === 'error'
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                }`}
              >
                {locationMessage.type === 'error' ? (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{locationMessage.text}</span>
              </div>
            )}
          </div>

          {/* Community Reports Feed */}
          <div className="space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white">
              Community Observations ({filteredReports.length})
            </h2>

            {filteredReports.length === 0 ? (
              <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-8 text-center">
                <MapPin className="w-7 h-7 text-slate-400 dark:text-slate-500 mx-auto mb-2" />
                <p className="text-sm font-medium text-[#0B192C] dark:text-slate-100">
                  No community reports match the current filters
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Submit a verified observation using the form on the right to
                  populate the WasteWatch map.
                </p>
              </div>
            ) : (
              filteredReports.map((rep) => {
                const isOwner = user?.uid === rep.uid;
                const canModerate = isAdmin;
                const hasVoted = votedReportIds.has(rep.id);
                const hasValidCoords = isValidCoordinates(rep.lat, rep.lng);
                return (
                  <div
                    key={rep.id}
                    className={`bg-white dark:bg-[#0B192C] border rounded-xl p-5 transition-colors ${
                      selectedReportId === rep.id
                        ? 'border-emerald-600 dark:border-emerald-400'
                        : 'border-slate-200 dark:border-[#1E3252]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            {rep.category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Severity: {rep.severity}</span>
                          <span aria-hidden="true">·</span>
                          <span>Status: {rep.status}</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSelectReportFromFeed(rep)}
                          className="text-left font-display text-lg font-semibold text-[#0B192C] dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                        >
                          {rep.title}
                        </button>

                        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                          {rep.description}
                        </p>

                        <div className="text-xs text-slate-500 dark:text-slate-400 pt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>Location: {rep.locationLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {hasValidCoords
                              ? `${rep.lat.toFixed(4)}, ${rep.lng.toFixed(4)}`
                              : 'Coordinates unavailable'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {formatReportTimestamp(rep.createdAt)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Observer: {rep.authorName}</span>
                        </div>
                      </div>

                      {rep.photoDataUrl && (
                        <div className="w-full sm:w-28 h-24 rounded-lg overflow-hidden bg-slate-100 dark:bg-[#0F2138] border border-slate-200 dark:border-[#1E3252] shrink-0">
                          <img
                            src={rep.photoDataUrl}
                            alt={rep.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#1E3252] flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={hasVoted || upvotingId === rep.id}
                        onClick={() => void handleUpvote(rep)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-65 ${
                          hasVoted
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40'
                            : 'bg-slate-100 dark:bg-[#0F2138] hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-[#0B192C] dark:text-slate-200 hover:text-emerald-800 dark:hover:text-emerald-300'
                        }`}
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        {hasVoted ? 'Confirmed' : 'Confirm Spot'} (
                        <span className="font-mono tabular-nums">
                          {rep.upvotes}
                        </span>
                        )
                      </button>

                      {(isOwner || canModerate) && (
                        <div className="flex items-center gap-2">
                          {canModerate && (
                            <select
                              aria-label="Update report status"
                              value={rep.status}
                              onChange={(e) =>
                                void handleUpdateStatus(
                                  rep,
                                  e.target.value as ReportStatus
                                )
                              }
                              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 rounded-md"
                            >
                              {REPORT_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDeleteReport(rep.id)}
                            aria-label={`Delete ${rep.title}`}
                            className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Report Submission Form */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 transition-colors">
          <h2 className="font-display text-xl font-semibold text-[#0B192C] dark:text-white mb-1">
            Submit Field Observation
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
            Click directly on the map, tap &ldquo;Use My Current Location&rdquo;,
            or enter coordinates manually, then document the waste site.
          </p>

          {!user && (
            <div className="mb-5 p-4 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#1E3252] text-xs text-slate-700 dark:text-slate-300 space-y-3">
              <p>Sign in with Google to publish geotagged field observations.</p>
              <button
                type="button"
                onClick={onSignIn}
                className="w-full py-2 bg-[#0B192C] dark:bg-emerald-600 hover:bg-emerald-700 dark:hover:bg-emerald-500 text-white font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Sign In to Report
              </button>
            </div>
          )}

          {formError && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {formSuccess && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formSuccess}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleCreateReport(e)} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Incident Title
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Plastic film accumulation at storm drain"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ReportCategory)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
                >
                  {REPORT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Severity
                </label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as ReportSeverity)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
                >
                  {SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Location Description &amp; Coordinates
                </label>
                <button
                  type="button"
                  disabled={locating}
                  onClick={handleUseCurrentLocation}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 disabled:opacity-50 cursor-pointer"
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                  {locating ? 'Locating...' : 'Use My Current Location'}
                </button>
              </div>
              <input
                type="text"
                required
                maxLength={140}
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="Street intersection, park, or creek name"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg mb-2 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  value={latInput}
                  onChange={(e) => setLatInput(e.target.value)}
                  placeholder="Latitude (e.g. 51.5074)"
                  aria-label="Latitude"
                  className="px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg"
                />
                <input
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  value={lngInput}
                  onChange={(e) => setLngInput(e.target.value)}
                  placeholder="Longitude (e.g. -0.1278)"
                  aria-label="Longitude"
                  className="px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg"
                />
              </div>
              {!selectedLocation && (
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  No coordinates selected yet. Click the map or tap &ldquo;Use My Current Location&rdquo;.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Field Description
              </label>
              <textarea
                rows={3}
                required
                maxLength={1200}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe material composition, approximate volume, and proximity to waterways..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Optional Field Photo
              </label>
              <label className="flex items-center justify-center gap-2 px-3 py-2.5 border border-dashed border-slate-300 dark:border-[#243B5E] hover:border-emerald-600 dark:hover:border-emerald-400 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer bg-slate-50 dark:bg-[#0F2138] transition-colors">
                <Upload className="w-4 h-4" />
                {photoDataUrl ? 'Photo Attached (Replace)' : 'Attach Photo'}
                <input
                  type="file"
                  accept=".jfif,.jpg,.jpeg,.png,.webp,.gif,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handlePhotoUpload(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-[#0B192C] dark:bg-emerald-600 hover:bg-emerald-700 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? 'Publishing Report...' : 'Publish Observation'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
