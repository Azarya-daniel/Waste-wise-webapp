import React, { useState, useRef, useEffect, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  Upload,
  Camera,
  Send,
  AlertCircle,
  CheckCircle2,
  Trash2,
  BookmarkCheck,
  Loader2,
  RotateCcw,
  X,
  Leaf,
  Sprout,
  Clock,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ApiRequestError,
  getRemainingClientQuotaCooldownSeconds,
  postApiJson,
} from '../lib/apiClient';
import {
  encodeCanvasToJpegBlobUnderLimit,
  isSupportedFileMetadata,
  processImageForAnalysis,
} from '../lib/imageProcessor';
import {
  normalizeWasteCategory,
  validateAndNormalizeWasteAnalysis,
} from '../lib/wasteAnalysisSchema';
import type {
  ChatMessage,
  SavedScanRecord,
  WasteAnalysisResult,
} from '../types';

interface AIWasteIntelligenceProps {
  user: User | null;
  onSignIn: () => void;
  pendingSpecimen: { imageUrl: string; label: string } | null;
  onClearPendingSpecimen: () => void;
  externalScans?: SavedScanRecord[];
  pendingScanRecord?: SavedScanRecord | null;
  onClearPendingScanRecord?: () => void;
}

const LAB_SPECIMENS = [
  {
    label: 'PET #1 Bottle',
    url: '/src/assets/images/specimen_pet_bottle_1796322768647.jpg',
  },
  {
    label: 'Circuit Board (E-Waste)',
    url: '/src/assets/images/specimen_ewaste_pcb_1796322769225.jpg',
  },
  {
    label: 'Aluminum Can',
    url: '/src/assets/images/specimen_aluminum_can_1796322770012.jpg',
  },
  {
    label: 'Organic Fractions',
    url: '/src/assets/images/specimen_organic_compost_1796322769292.jpg',
  },
];

export const AIWasteIntelligence: React.FC<AIWasteIntelligenceProps> = ({
  user,
  onSignIn,
  pendingSpecimen,
  onClearPendingSpecimen,
  externalScans,
  pendingScanRecord,
  onClearPendingScanRecord,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [imageNotice, setImageNotice] = useState<string | null>(null);
  const [userContext, setUserContext] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authPromptRequired, setAuthPromptRequired] = useState(false);
  const [rateLimitMessage, setRateLimitMessage] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(() =>
    getRemainingClientQuotaCooldownSeconds('/api/analyze-waste')
  );
  const [chatCooldownSeconds, setChatCooldownSeconds] = useState<number>(() =>
    getRemainingClientQuotaCooldownSeconds('/api/waste-chat')
  );
  const [analysis, setAnalysis] = useState<WasteAnalysisResult | null>(null);
  const [savedScanId, setSavedScanId] = useState<string | null>(null);
  const [savingScan, setSavingScan] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Follow-up scientific chat
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Saved Firestore scan history (reuses lifted App listener when provided)
  const [localScanHistory, setLocalScanHistory] = useState<SavedScanRecord[]>([]);
  const scanHistory = externalScans ?? localScanHistory;

  // Live camera capture modal
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const analyzingLockRef = useRef(false);
  const savingScanLockRef = useRef(false);
  const chatLockRef = useRef(false);
  const lastAnalyzedKeyRef = useRef<string | null>(null);
  const analysisRef = useRef<WasteAnalysisResult | null>(null);
  const scanAbortRef = useRef<AbortController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    analysisRef.current = analysis;
  }, [analysis]);

  useEffect(() => {
    if (user) {
      setAuthPromptRequired(false);
    }
  }, [user]);

  useEffect(() => {
    if (cooldownSeconds <= 0) {
      setRateLimitMessage(null);
      return;
    }
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => {
        if (prev <= 1) {
          setRateLimitMessage(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    if (chatCooldownSeconds <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setChatCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [chatCooldownSeconds]);

  useEffect(() => {
    if (externalScans !== undefined) {
      return;
    }
    if (!user) {
      setLocalScanHistory([]);
      return;
    }
    const q = query(
      collection(db, 'scans'),
      where('uid', '==', user.uid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: SavedScanRecord[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SavedScanRecord, 'id'>),
          }))
          .sort((a, b) => {
            const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return tb - ta;
          });
        setLocalScanHistory(items);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'scans');
        } catch {
          // Logged by handleFirestoreError; avoid unhandled async exception in listener
        }
      }
    );
    return () => unsub();
  }, [user, externalScans]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCameraError(null);
  }, []);

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
      chatAbortRef.current?.abort();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (cameraOpen && streamRef.current && videoRef.current) {
      const videoEl = videoRef.current;
      if (videoEl.srcObject !== streamRef.current) {
        videoEl.srcObject = streamRef.current;
      }
      void videoEl.play().catch(() => {});
    }
  }, [cameraOpen]);

  const buildScanKey = useCallback(
    (b64: string, mime: string, contextText: string) =>
      `${mime}:${b64.length}:${b64.slice(0, 64)}:${b64.slice(-64)}:${contextText.trim()}`,
    []
  );

  const runAnalysis = useCallback(
    async (b64: string, mime: string, contextText: string) => {
      if (analyzingLockRef.current) {
        return;
      }

      if (!user) {
        setAuthPromptRequired(true);
        setError(
          'Please sign in with Google to analyze uploaded photographs with Gemini AI.'
        );
        return;
      }

      const activeCooldown = getRemainingClientQuotaCooldownSeconds('/api/analyze-waste');
      if (activeCooldown > 0) {
        setCooldownSeconds(activeCooldown);
        setRateLimitMessage(
          `AI analysis is temporarily unavailable due to usage limits. Please wait ${activeCooldown} seconds before trying again.`
        );
        return;
      }

      const scanKey = buildScanKey(b64, mime, contextText);
      if (
        lastAnalyzedKeyRef.current === scanKey &&
        analysisRef.current !== null
      ) {
        setImageNotice(
          'Already showing the analysis for this specimen and observation notes. Edit notes or select a new image to run another scan.'
        );
        return;
      }

      analyzingLockRef.current = true;
      scanAbortRef.current?.abort();
      const controller = new AbortController();
      scanAbortRef.current = controller;

      setAnalyzing(true);
      setError(null);
      setAuthPromptRequired(false);
      setSaveError(null);
      setRateLimitMessage(null);
      setAnalysis(null);
      setSavedScanId(null);
      setChatHistory([]);
      setChatError(null);

      try {
        const data = await postApiJson<{ analysis?: unknown }>(
          '/api/analyze-waste',
          {
            imageBase64: b64,
            mimeType: mime,
            userContext: contextText,
          },
          'material analysis',
          { signal: controller.signal }
        );

        const validated = validateAndNormalizeWasteAnalysis(data?.analysis);
        if (!validated.ok) {
          throw new Error(validated.error);
        }

        lastAnalyzedKeyRef.current = scanKey;
        setAnalysis(validated.data);
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 499) {
          return;
        }
        if (
          err instanceof ApiRequestError &&
          (err.status === 401 || err.source === 'auth')
        ) {
          setAuthPromptRequired(true);
          setError(err.message);
        } else if (
          err instanceof ApiRequestError &&
          (err.status === 429 ||
            err.source === 'quota' ||
            err.source === 'rate-limit')
        ) {
          const waitSec =
            err.retryAfterSeconds ??
            (getRemainingClientQuotaCooldownSeconds('/api/analyze-waste') || 30);
          setCooldownSeconds(waitSec);
          if (err.source === 'quota') {
            setChatCooldownSeconds(waitSec);
          }
          setRateLimitMessage(
            err.message ||
              `AI analysis is temporarily unavailable due to usage limits. Please wait ${waitSec} seconds before trying again.`
          );
          setError(null);
        } else {
          setError(
            err instanceof Error ? err.message : 'Unable to analyze specimen.'
          );
        }
      } finally {
        analyzingLockRef.current = false;
        setAnalyzing(false);
      }
    },
    [buildScanKey, user]
  );

  const handleLoadSpecimenUrl = useCallback(
    async (url: string, label: string) => {
      if (analyzingLockRef.current) return;
      const activeCooldown = getRemainingClientQuotaCooldownSeconds('/api/analyze-waste');
      if (activeCooldown > 0) {
        setCooldownSeconds(activeCooldown);
        setRateLimitMessage(
          `AI analysis is temporarily unavailable due to usage limits. Please wait ${activeCooldown} seconds before trying again.`
        );
        return;
      }
      try {
        setError(null);
        setImageNotice(null);
        const resp = await fetch(url);
        if (!resp.ok) throw new Error('Could not load specimen photo.');
        const blob = await resp.blob();
        const processed = await processImageForAnalysis(blob, url);
        const specimenContext = `Lab specimen: ${label}`;
        const scanKey = buildScanKey(
          processed.base64,
          processed.mimeType,
          specimenContext
        );
        if (
          lastAnalyzedKeyRef.current === scanKey &&
          analysisRef.current !== null
        ) {
          setImageNotice(`Already displaying analysis for ${label}.`);
          return;
        }
        setPreviewUrl(processed.previewUrl);
        setImageBase64(processed.base64);
        setMimeType(processed.mimeType);
        setImageNotice(processed.notice ?? null);
        setUserContext(specimenContext);
        await runAnalysis(
          processed.base64,
          processed.mimeType,
          specimenContext
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Could not load specimen.'
        );
      }
    },
    [buildScanKey, runAnalysis]
  );

  useEffect(() => {
    if (pendingSpecimen) {
      const target = pendingSpecimen;
      onClearPendingSpecimen();
      void handleLoadSpecimenUrl(target.imageUrl, target.label);
    }
  }, [pendingSpecimen, onClearPendingSpecimen, handleLoadSpecimenUrl]);

  const handleFileSelected = async (file: File) => {
    if (analyzingLockRef.current) return;
    setError(null);
    setImageNotice(null);
    if (!isSupportedFileMetadata(file)) {
      setError(
        'Please select a valid image file (JPG, JPEG, JFIF, PNG, WEBP, or GIF).'
      );
      return;
    }
    try {
      const processed = await processImageForAnalysis(file, file.name);
      const scanKey = buildScanKey(
        processed.base64,
        processed.mimeType,
        userContext
      );
      setPreviewUrl(processed.previewUrl);
      setImageBase64(processed.base64);
      setMimeType(processed.mimeType);
      if (
        lastAnalyzedKeyRef.current === scanKey &&
        analysisRef.current !== null
      ) {
        setImageNotice(
          'This image matches your active scan result. Edit observation notes or choose another photo for a new scan.'
        );
        return;
      }
      setImageNotice(processed.notice ?? null);
      await runAnalysis(processed.base64, processed.mimeType, userContext);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not process image file.'
      );
    }
  };

  const openCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraOpen(true);
      setCameraError(
        'Live camera preview is not supported in this browser. Tap Upload Photo to choose or take a picture.'
      );
      return;
    }
    setCameraError(null);
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        void videoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraError(
        'Camera access is unavailable or denied. Please use Upload Photo instead.'
      );
    }
  };

  const capturePhoto = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError(
        'Camera stream is still initializing. Please wait a moment and try again.'
      );
      return;
    }
    const maxDim = 1280;
    let width = video.videoWidth;
    let height = video.videoHeight;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    stopCamera();
    try {
      const { base64, dataUrl } = await encodeCanvasToJpegBlobUnderLimit(canvas);
      setPreviewUrl(dataUrl);
      setImageBase64(base64);
      setMimeType('image/jpeg');
      setImageNotice(null);
      await runAnalysis(base64, 'image/jpeg', userContext);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to process captured photo.'
      );
    }
  };

  const handleSaveScan = async () => {
    if (savingScanLockRef.current) return;
    if (!user) {
      onSignIn();
      return;
    }
    if (!analysis || savedScanId) return;

    savingScanLockRef.current = true;
    setSavingScan(true);
    setSaveError(null);

    const baseProps = analysis.physicalChemicalProperties
      .filter(
        (item) =>
          item.property !== 'Secondary Materials' &&
          item.property !== 'Composite Structure'
      )
      .slice(0, analysis.isComposite || analysis.secondaryMaterials.length > 0 ? 8 : 10)
      .map((item) => ({
        property: item.property.slice(0, 100),
        value: item.value.slice(0, 200),
      }));

    if (analysis.secondaryMaterials.length > 0 && baseProps.length < 10) {
      baseProps.push({
        property: 'Secondary Materials',
        value: analysis.secondaryMaterials.join('; ').slice(0, 200),
      });
    }
    if (analysis.isComposite && baseProps.length < 10) {
      baseProps.push({
        property: 'Composite Structure',
        value: 'Multi-material or layered assembly',
      });
    }

    const boundedProps = baseProps.slice(0, 10);
    const boundedOptions = analysis.recyclingOrReuseOptions
      .slice(0, 10)
      .map((opt) => opt.slice(0, 300));

    try {
      const ref = await addDoc(collection(db, 'scans'), {
        uid: user.uid,
        objectName: analysis.objectName.slice(0, 140),
        material: (analysis.primaryMaterial || analysis.material).slice(0, 140),
        wasteCategory: analysis.wasteCategory,
        subCategory: analysis.subCategory.slice(0, 160),
        organicFraction: analysis.organicFraction.slice(0, 300),
        wasteNature: analysis.wasteNature,
        categoryRationale: analysis.categoryRationale.slice(0, 1000),
        resinCode: (analysis.resinCode || 'N/A').slice(0, 20),
        confidence: analysis.confidence,
        confidenceScore: Math.max(0, Math.min(100, Math.round(analysis.confidenceScore))),
        summary: analysis.summary.slice(0, 1000),
        composition: analysis.composition.slice(0, 1000),
        physicalChemicalProperties: boundedProps,
        environmentalConsequences: analysis.environmentalConsequences.slice(
          0,
          1000
        ),
        biodegradability: analysis.biodegradability.slice(0, 600),
        compostingSuitability: analysis.compostingSuitability.slice(0, 800),
        recyclingOrReuseOptions: boundedOptions,
        recommendedAction: analysis.recommendedAction.slice(0, 800),
        uncertaintyNotes: analysis.uncertaintyNotes.slice(0, 600),
        createdAt: serverTimestamp(),
      });
      setSavedScanId(ref.id);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'scans');
      } catch {
        setSaveError(
          'Could not save scan to your Firestore archive. Please confirm you are signed in with a verified Google account.'
        );
      }
    } finally {
      savingScanLockRef.current = false;
      setSavingScan(false);
    }
  };

  const handleDeleteSavedScan = async (id: string) => {
    setSaveError(null);
    try {
      await deleteDoc(doc(db, 'scans', id));
      if (savedScanId === id) {
        setSavedScanId(null);
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `scans/${id}`);
      } catch {
        setSaveError('Unable to delete archived scan record.');
      }
    }
  };

  const handleLoadHistoryRecord = useCallback((rec: SavedScanRecord) => {
    setPreviewUrl(null);
    setImageBase64(null);
    setError(null);
    setSaveError(null);
    setSavedScanId(rec.id);

    const savedProps = rec.physicalChemicalProperties ?? [];
    const secondaryProp = savedProps.find(
      (p) => p.property === 'Secondary Materials'
    );
    const compositeProp = savedProps.find(
      (p) => p.property === 'Composite Structure'
    );
    const reconstructedSecondary =
      rec.secondaryMaterials ??
      (secondaryProp
        ? secondaryProp.value
            .split(';')
            .map((s) => s.trim())
            .filter(Boolean)
        : []);
    const reconstructedComposite =
      typeof rec.isComposite === 'boolean'
        ? rec.isComposite
        : Boolean(compositeProp) || reconstructedSecondary.length > 0;

    const normalized = validateAndNormalizeWasteAnalysis({
      objectName: rec.objectName,
      material: rec.material,
      primaryMaterial: rec.primaryMaterial ?? rec.material,
      secondaryMaterials: reconstructedSecondary,
      isComposite: reconstructedComposite,
      wasteCategory: rec.wasteCategory,
      subCategory: rec.subCategory,
      organicFraction: rec.organicFraction,
      wasteNature: rec.wasteNature,
      categoryRationale: rec.categoryRationale,
      resinCode: rec.resinCode,
      confidence: rec.confidence,
      confidenceScore:
        typeof rec.confidenceScore === 'number'
          ? rec.confidenceScore
          : rec.confidence === 'high'
          ? 85
          : rec.confidence === 'medium'
          ? 60
          : 35,
      summary: rec.summary,
      composition: rec.composition,
      physicalChemicalProperties: savedProps.filter(
        (p) =>
          p.property !== 'Secondary Materials' &&
          p.property !== 'Composite Structure'
      ),
      environmentalConsequences: rec.environmentalConsequences,
      biodegradability: rec.biodegradability,
      compostingSuitability: rec.compostingSuitability,
      recyclingOrReuseOptions: rec.recyclingOrReuseOptions ?? [],
      recommendedAction: rec.recommendedAction,
      uncertaintyNotes: rec.uncertaintyNotes,
    });
    if (normalized.ok) {
      setAnalysis(normalized.data);
    }
    setChatHistory([]);
  }, []);

  useEffect(() => {
    if (pendingScanRecord) {
      const target = pendingScanRecord;
      onClearPendingScanRecord?.();
      handleLoadHistoryRecord(target);
    }
  }, [pendingScanRecord, onClearPendingScanRecord, handleLoadHistoryRecord]);

  const handleSendChat = async (question?: string) => {
    const text = (question ?? chatInput).trim();
    if (!text || !analysis || chatLockRef.current) return;
    if (!user) {
      setChatError('Please sign in with Google to ask follow-up scientific questions.');
      onSignIn();
      return;
    }

    const activeCooldown = getRemainingClientQuotaCooldownSeconds('/api/waste-chat');
    if (activeCooldown > 0) {
      setChatCooldownSeconds(activeCooldown);
      setChatError(
        `AI assistant is temporarily unavailable due to usage limits. Please wait ${activeCooldown}s before trying again.`
      );
      return;
    }
    if (!question) setChatInput('');

    const previousHistory = chatHistory;
    const nextHistory: ChatMessage[] = [
      ...previousHistory,
      { role: 'user', text },
    ];
    chatLockRef.current = true;
    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;

    setChatHistory(nextHistory);
    setChatLoading(true);
    setChatError(null);

    try {
      const data = await postApiJson<{ reply?: string }>(
        '/api/waste-chat',
        {
          materialContext: analysis,
          history: previousHistory,
          message: text,
        },
        'follow-up question',
        { signal: controller.signal }
      );
      if (typeof data?.reply !== 'string' || !data.reply.trim()) {
        throw new Error('AI assistant returned an empty reply.');
      }
      setChatHistory([
        ...nextHistory,
        { role: 'model', text: data.reply },
      ]);
    } catch (err) {
      setChatHistory(previousHistory);
      if (!question) {
        setChatInput(text);
      }
      if (err instanceof ApiRequestError && err.status === 499) {
        return;
      }
      if (
        err instanceof ApiRequestError &&
        (err.status === 429 ||
          err.source === 'quota' ||
          err.source === 'rate-limit')
      ) {
        const waitSec =
          err.retryAfterSeconds ??
          (getRemainingClientQuotaCooldownSeconds('/api/waste-chat') || 30);
        setChatCooldownSeconds(waitSec);
        if (err.source === 'quota') {
          setCooldownSeconds(waitSec);
        }
        setChatError(
          err.message ||
            `AI assistant is temporarily unavailable due to usage limits. Please wait ${waitSec}s before trying again.`
        );
      } else {
        setChatError(
          err instanceof Error ? err.message : 'Unable to reach AI assistant.'
        );
      }
    } finally {
      chatLockRef.current = false;
      setChatLoading(false);
    }
  };

  const confidenceLabel =
    analysis?.confidence === 'high'
      ? 'High Identification Confidence'
      : analysis?.confidence === 'medium'
      ? 'Moderate Confidence · Verify Marks'
      : 'Low Confidence · Ambiguous Pixels';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      {/* Header */}
      <div className="max-w-3xl mb-8">
        <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
          Module 01 · Multimodal Vision &amp; Polymer Chemistry
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B192C] dark:text-white">
          AI Waste Intelligence
        </h1>
        <p className="mt-2.5 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          Upload or capture an image of any waste material. Gemini inspects
          structural cues and surface characteristics to produce a scientific
          material report, disclose diagnostic uncertainty, and answer
          chemistry follow-up questions.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Capture & Sample Controls + Saved History */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5">
            <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mb-3">
              Specimen Input
            </h2>

            {/* Upload Dropzone */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFileSelected(file);
              }}
              className="border border-dashed border-slate-300 dark:border-[#243B5E] hover:border-emerald-600 dark:hover:border-emerald-400 rounded-lg bg-slate-50/80 dark:bg-[#0F2138] p-5 text-center transition-colors"
            >
              {previewUrl ? (
                <div className="space-y-3">
                  <div className="aspect-[4/3] rounded-md overflow-hidden bg-slate-200 dark:bg-[#132642]">
                    <img
                      src={previewUrl}
                      alt="Selected waste specimen"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 text-xs font-semibold text-[#0B192C] dark:text-slate-100 bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#243B5E] rounded-md hover:bg-slate-100 dark:hover:bg-[#163052] cursor-pointer"
                    >
                      Replace Image
                    </button>
                    {imageBase64 && (
                      <button
                        type="button"
                        disabled={analyzing || cooldownSeconds > 0}
                        onClick={() =>
                          void runAnalysis(imageBase64, mimeType, userContext)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 rounded-md cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {cooldownSeconds > 0
                          ? `Wait ${cooldownSeconds}s`
                          : analysis
                          ? 'Re-Analyze'
                          : 'Analyze Specimen'}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="py-4">
                  <Upload className="w-8 h-8 text-slate-400 dark:text-slate-400 mx-auto mb-3" />
                  <p className="text-sm font-medium text-[#0B192C] dark:text-white">
                    Drop specimen photo here
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    JPG, JPEG, JFIF, PNG, WEBP, or GIF
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B192C] hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 rounded-lg transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Photo
                    </button>
                    <button
                      type="button"
                      onClick={() => void openCamera()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B192C] dark:text-slate-100 bg-white dark:bg-[#0B192C] border border-slate-300 dark:border-[#243B5E] hover:bg-slate-100 dark:hover:bg-[#163052] rounded-lg transition-colors cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Use Camera
                    </button>
                  </div>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept=".jfif,.jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif,image/jfif,image/pjpeg,image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileSelected(f);
                  e.target.value = '';
                }}
              />
            </div>

            {imageNotice && (
              <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#243B5E] rounded-lg px-3 py-2">
                {imageNotice}
              </p>
            )}

            {/* Optional field observation */}
            <div className="mt-4">
              <label
                htmlFor="specimen-context"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Optional Observation Notes (markings, texture, origin)
              </label>
              <input
                id="specimen-context"
                type="text"
                value={userContext}
                onChange={(e) => setUserContext(e.target.value)}
                placeholder="e.g., Embossed #5 PP on base, flexible lid"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F2138] text-[#0B192C] dark:text-slate-100 dark:placeholder:text-slate-400 border border-slate-300 dark:border-[#243B5E] rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
              />
            </div>

            {/* Quick Lab Specimens */}
            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-[#1E3252]">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                Quick Lab Specimens
              </p>
              <div className="grid grid-cols-2 gap-2">
                {LAB_SPECIMENS.map((spec) => (
                  <button
                    key={spec.label}
                    type="button"
                    disabled={analyzing || cooldownSeconds > 0}
                    onClick={() =>
                      void handleLoadSpecimenUrl(spec.url, spec.label)
                    }
                    className="text-left px-3 py-2 text-xs font-medium text-[#0B192C] dark:text-slate-100 bg-slate-50 dark:bg-[#0F2138] hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-slate-200 dark:border-[#243B5E] hover:border-emerald-400 rounded-lg transition-colors truncate cursor-pointer disabled:opacity-50"
                  >
                    {spec.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Saved Scan History */}
          <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-base font-semibold text-[#0B192C] dark:text-white">
                Saved Scan Archive
              </h2>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {user ? `${scanHistory.length} saved` : 'Sign in'}
              </span>
            </div>

            {!user ? (
              <div className="text-xs text-slate-600 dark:text-slate-300 space-y-3">
                <p>
                  Sign in with Google to persist AI material analyses across
                  sessions.
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="w-full py-2 px-3 bg-[#0B192C] hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Sign In to Save Scans
                </button>
              </div>
            ) : scanHistory.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No scans archived yet. Analyze a specimen and click Save to
                Archive.
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {scanHistory.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-[#243B5E] hover:border-emerald-500 dark:hover:border-emerald-400 bg-slate-50/70 dark:bg-[#0F2138] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadHistoryRecord(item)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#0B192C] dark:text-white truncate">
                        {item.objectName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {normalizeWasteCategory(item.wasteCategory)}
                        {item.resinCode && item.resinCode !== 'N/A'
                          ? ` · ${item.resinCode}`
                          : item.subCategory
                          ? ` · ${item.subCategory}`
                          : ''}
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${item.objectName}`}
                      onClick={() => void handleDeleteSavedScan(item.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Scientific Report + Follow-up Chat */}
        <div className="lg:col-span-8 space-y-6">
          {(rateLimitMessage || cooldownSeconds > 0) && (
            <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-500/35 rounded-xl p-4 flex items-start gap-3 text-amber-950 dark:text-amber-100">
              <Clock className="w-5 h-5 shrink-0 text-amber-700 dark:text-amber-300 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold">
                  AI Analysis Temporarily Unavailable (Usage Limit)
                </p>
                <p className="mt-1 text-amber-900 dark:text-amber-200">
                  {rateLimitMessage ||
                    'AI analysis is temporarily unavailable due to usage limits.'}
                </p>
                {cooldownSeconds > 0 && (
                  <p className="mt-1.5 text-xs font-mono text-amber-800 dark:text-amber-300 tabular-nums">
                    Retry available in {cooldownSeconds}s
                  </p>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/35 rounded-xl p-4 flex items-start justify-between gap-3 text-rose-900 dark:text-rose-100">
              <div className="flex items-start gap-3 text-sm">
                <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {authPromptRequired ? 'Sign-In Required' : 'Analysis Error'}
                  </p>
                  <p className="mt-1 text-rose-800 dark:text-rose-200">{error}</p>
                </div>
              </div>
              {authPromptRequired && !user && (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-3.5 py-2 bg-[#0B192C] hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign In with Google
                </button>
              )}
            </div>
          )}

          {saveError && (
            <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/35 rounded-xl p-3.5 text-xs text-rose-800 dark:text-rose-200">
              {saveError}
            </div>
          )}

          {analyzing && (
            <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-12 text-center">
              <Loader2 className="w-8 h-8 text-emerald-700 dark:text-emerald-400 animate-spin mx-auto mb-3" />
              <h3 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white">
                Examining Specimen Morphology &amp; Material Signatures
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Gemini AI is evaluating structural polymer, metal, fiber, or
                electronic indicators...
              </p>
            </div>
          )}

          {!analyzing && !analysis && !error && !rateLimitMessage && (
            <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-10 text-center">
              <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
                Ready for Specimen Input
              </p>
              <h3 className="font-display text-xl font-semibold text-[#0B192C] dark:text-white">
                Upload a photograph or select a lab specimen to begin
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto">
                The scientific report will break down material identity, resin
                code, chemical composition, environmental persistence,
                recycling pathways, and visual uncertainty bounds.
              </p>
            </div>
          )}

          {!analyzing && analysis && (
            <>
              {/* Scientific Report */}
              <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl overflow-hidden">
                <div className="bg-slate-50 dark:bg-[#0F2138] text-[#0B192C] dark:text-white border-b border-slate-200 dark:border-[#1E3252] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-emerald-700 dark:text-emerald-300">
                      <span>{analysis.wasteCategory}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {analysis.resinCode && analysis.resinCode !== 'N/A'
                          ? analysis.resinCode
                          : analysis.subCategory}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {analysis.confidenceScore}% Visual Evidence
                      </span>
                    </div>
                    <h2 className="font-display text-2xl font-bold mt-1.5">
                      {analysis.objectName}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                      Primary Material:{' '}
                      <strong className="text-[#0B192C] dark:text-white">
                        {analysis.primaryMaterial || analysis.material}
                      </strong>
                    </p>
                    {analysis.secondaryMaterials.length > 0 && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Secondary Layers / Components:{' '}
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {analysis.secondaryMaterials.join(', ')}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {analysis.wasteCategory ===
                      'Organic / Biodegradable Waste' && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-md border bg-emerald-50 dark:bg-emerald-500/20 border-emerald-300 dark:border-emerald-400/60 text-emerald-800 dark:text-emerald-200">
                        <Leaf className="w-3.5 h-3.5" />
                        Organic / Biodegradable
                      </span>
                    )}

                    {analysis.isComposite && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-md border bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-500/50 text-amber-800 dark:text-amber-200">
                        Composite Assembly
                      </span>
                    )}

                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-md border ${
                        analysis.confidence === 'high'
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-500/50 dark:text-emerald-200'
                          : analysis.confidence === 'medium'
                          ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/60 dark:border-amber-500/50 dark:text-amber-200'
                          : 'bg-rose-50 border-rose-300 text-rose-800 dark:bg-rose-950/60 dark:border-rose-500/50 dark:text-rose-200'
                      }`}
                    >
                      {analysis.confidence === 'high' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5" />
                      )}
                      {confidenceLabel}
                    </span>

                    <button
                      type="button"
                      disabled={savingScan || Boolean(savedScanId)}
                      onClick={() => void handleSaveScan()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:bg-emerald-100 disabled:text-emerald-800 dark:disabled:bg-emerald-900 dark:disabled:text-emerald-200 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <BookmarkCheck className="w-3.5 h-3.5" />
                      {savedScanId
                        ? 'Archived'
                        : savingScan
                        ? 'Saving...'
                        : 'Save to Archive'}
                    </button>
                  </div>
                </div>

                <div className="p-6 space-y-6">
                  {(analysis.wasteCategory === 'Organic / Biodegradable Waste' ||
                    analysis.wasteNature === 'mixed' ||
                    analysis.isComposite) && (
                    <div
                      className={`p-4 rounded-lg border flex items-start gap-3 ${
                        analysis.wasteCategory === 'Organic / Biodegradable Waste'
                          ? 'bg-emerald-50/80 dark:bg-emerald-950/45 border-emerald-200 dark:border-emerald-500/35 text-emerald-950 dark:text-emerald-100'
                          : 'bg-amber-50/70 dark:bg-amber-950/45 border-amber-200 dark:border-amber-500/35 text-amber-950 dark:text-amber-100'
                      }`}
                    >
                      <Sprout
                        className={`w-5 h-5 shrink-0 mt-0.5 ${
                          analysis.wasteCategory === 'Organic / Biodegradable Waste'
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      />
                      <div className="text-xs sm:text-sm space-y-1">
                        <p className="font-semibold">
                          {analysis.wasteCategory === 'Organic / Biodegradable Waste'
                            ? `Organic / Biodegradable Stream · ${analysis.subCategory}`
                            : analysis.wasteNature === 'mixed'
                            ? 'Mixed Waste Stream Detected (Biological + Synthetic/Treated)'
                            : 'Composite Multi-Material Assembly Detected'}
                        </p>
                        <p className="leading-relaxed opacity-90">
                          <strong>Fraction:</strong> {analysis.organicFraction}
                        </p>
                      </div>
                    </div>
                  )}

                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      Executive Summary
                    </h3>
                    <p className="text-sm sm:text-base text-slate-800 dark:text-slate-200 leading-relaxed">
                      {analysis.summary}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100 dark:border-[#1E3252]">
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Classification Rationale ({analysis.wasteNature.toUpperCase()})
                      </h3>
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {analysis.categoryRationale}
                      </p>
                    </div>
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Subcategory &amp; Biodegradable Fraction
                      </h3>
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        <strong className="text-[#0B192C] dark:text-white">
                          {analysis.subCategory}
                        </strong>
                        <span className="block mt-1 text-slate-600 dark:text-slate-400">
                          {analysis.organicFraction}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100 dark:border-[#1E3252]">
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Scientific Composition
                      </h3>
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {analysis.composition}
                      </p>
                    </div>
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Biodegradability &amp; Persistence
                      </h3>
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {analysis.biodegradability}
                      </p>
                    </div>
                  </div>

                  {analysis.physicalChemicalProperties.length > 0 && (
                    <div className="pt-4 border-t border-slate-100 dark:border-[#1E3252]">
                      <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                        Physical &amp; Chemical Profile
                      </h3>
                      <div className="overflow-x-auto border border-slate-200 dark:border-[#1E3252] rounded-lg">
                        <table className="w-full text-left text-sm">
                          <tbody className="divide-y divide-slate-200 dark:divide-[#1E3252]">
                            {analysis.physicalChemicalProperties.map((prop) => (
                              <tr key={prop.property} className="bg-white dark:bg-[#0B192C]">
                                <th className="py-2.5 px-4 font-medium text-slate-600 dark:text-slate-300 w-1/3 bg-slate-50 dark:bg-[#0F2138]">
                                  {prop.property}
                                </th>
                                <td className="py-2.5 px-4 font-mono text-xs sm:text-sm text-[#0B192C] dark:text-slate-100 tabular-nums">
                                  {prop.value}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100 dark:border-[#1E3252]">
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Environmental Consequences
                      </h3>
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {analysis.environmentalConsequences}
                      </p>
                    </div>
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-1.5">
                        Recommended Management Approach
                      </h3>
                      <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed font-medium">
                        {analysis.recommendedAction}
                      </p>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-100 dark:border-[#1E3252]">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-1.5">
                      Composting &amp; Biological Treatment Suitability
                    </h3>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {analysis.compostingSuitability}
                    </p>
                  </div>

                  {analysis.recyclingOrReuseOptions.length > 0 && (
                    <div className="pt-4 border-t border-slate-100 dark:border-[#1E3252]">
                      <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                        Recovery, Recycling &amp; Reuse Pathways
                      </h3>
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {analysis.recyclingOrReuseOptions.map((opt) => (
                          <li
                            key={opt}
                            className="p-3 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 text-xs sm:text-sm text-[#0B192C] dark:text-emerald-100"
                          >
                            {opt}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Uncertainty & Limitations Box */}
                  <div className="p-4 rounded-lg bg-amber-50/80 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-500/35 text-sm text-amber-950 dark:text-amber-100">
                    <p className="font-mono text-xs uppercase tracking-wider text-amber-800 dark:text-amber-300 mb-1">
                      Identification Uncertainty &amp; Diagnostic Limitations
                    </p>
                    <p className="text-xs sm:text-sm leading-relaxed">
                      {analysis.uncertaintyNotes}
                    </p>
                  </div>
                </div>
              </div>

              {/* Follow-up Scientific AI Chat */}
              <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white">
                      Ask Follow-Up Scientific Questions
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Discuss polymer chemistry, additive risks, or recovery
                      physics for {analysis.objectName}.
                    </p>
                  </div>
                </div>

                {/* Starter questions */}
                {chatHistory.length === 0 && (
                  <div className="flex flex-wrap gap-2 mb-4">
                    {(analysis.wasteCategory === 'Organic / Biodegradable Waste'
                      ? [
                          'Should this go into home compost, Bokashi, or municipal green bin?',
                          'What is the C:N balance and methane risk if landfilled?',
                          'Are there hidden coatings, stickers, or odors I should manage first?',
                        ]
                      : [
                          'How is this material separated in a Material Recovery Facility?',
                          'What happens chemically if this is incinerated vs. landfilled?',
                          'Why do food residues or labels interfere with recycling?',
                        ]
                    ).map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={chatLoading || chatCooldownSeconds > 0}
                        onClick={() => void handleSendChat(q)}
                        className="text-left text-xs px-3 py-1.5 bg-slate-50 dark:bg-[#0F2138] hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-slate-200 dark:border-[#243B5E] hover:border-emerald-400 rounded-md text-[#0B192C] dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}

                {chatHistory.length > 0 && (
                  <div className="space-y-3 mb-4 max-h-80 overflow-y-auto pr-1">
                    {chatHistory.map((msg, idx) => (
                      <div
                        key={idx}
                        className={`p-3.5 rounded-lg text-sm leading-relaxed whitespace-pre-wrap ${
                          msg.role === 'user'
                            ? 'bg-[#0B192C] dark:bg-emerald-700 text-white ml-8'
                            : 'bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#243B5E] text-slate-800 dark:text-slate-100 mr-8'
                        }`}
                      >
                        <div className="text-[11px] font-mono uppercase tracking-wider opacity-70 mb-1">
                          {msg.role === 'user' ? 'You' : 'WasteWise Science AI'}
                        </div>
                        {msg.text}
                      </div>
                    ))}
                    {chatLoading && (
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#243B5E] text-xs text-slate-500 dark:text-slate-400 mr-8 flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700 dark:text-emerald-400" />
                        Formulating scientific response...
                      </div>
                    )}
                  </div>
                )}

                {chatError && (
                  <p className="text-xs text-rose-700 dark:text-rose-400 mb-3">{chatError}</p>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendChat();
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask about molecular bonds, thermal melting, leachate, or sorting..."
                    className="flex-1 px-3.5 py-2.5 text-sm bg-white dark:bg-[#0F2138] text-[#0B192C] dark:text-slate-100 dark:placeholder:text-slate-400 border border-slate-300 dark:border-[#243B5E] rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
                  />
                  <button
                    type="submit"
                    disabled={
                      chatLoading ||
                      chatCooldownSeconds > 0 ||
                      chatInput.trim().length === 0
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {chatCooldownSeconds > 0 ? `Wait ${chatCooldownSeconds}s` : 'Ask AI'}
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Camera Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-[#0B192C]/80 dark:bg-black/80 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B192C] rounded-xl max-w-lg w-full overflow-hidden border border-slate-200 dark:border-[#1E3252]">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-[#1E3252]">
              <h3 className="font-display text-base font-semibold text-[#0B192C] dark:text-white">
                Capture Waste Specimen
              </h3>
              <button
                type="button"
                onClick={stopCamera}
                aria-label="Close camera"
                className="p-1 text-slate-500 dark:text-slate-400 hover:text-[#0B192C] dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5">
              {cameraError ? (
                <p className="text-sm text-rose-700 dark:text-rose-400 py-8 text-center">
                  {cameraError}
                </p>
              ) : (
                <div className="aspect-[4/3] bg-slate-900 rounded-lg overflow-hidden">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="mt-4 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={stopCamera}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#0F2138] dark:border dark:border-[#243B5E] rounded-lg hover:bg-slate-200 dark:hover:bg-[#163052] cursor-pointer"
                >
                  Cancel
                </button>
                {!cameraError && (
                  <button
                    type="button"
                    onClick={() => void capturePhoto()}
                    className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 dark:bg-emerald-600 rounded-lg hover:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
                  >
                    Capture &amp; Analyze
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
