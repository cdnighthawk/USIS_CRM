import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  Divider,
  FormControl,
  IconButton,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
  Tab,
  Tabs,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  ArrowForward as ArrowForwardIcon,
  CheckCircle as PublishIcon,
  Close as CloseIcon,
  Download as DownloadIcon,
  Edit as EditIcon,
  FilterList as FilterIcon,
  InfoOutlined as InfoIcon,
  Search as SearchIcon,
  History as ActivityIcon,
  ZoomIn as ZoomInIcon,
  ZoomOut as ZoomOutIcon,
  PanToolAlt as CursorIcon,
  Brush as PenIcon,
  HorizontalRule as LineIcon,
  CropSquare as RectangleIcon,
  CircleOutlined as CircleIcon,
  CloudQueue as CloudIcon,
  ArrowRightAlt as ArrowIcon,
  Straighten as MeasureIcon,
  TextFields as TextIcon,
  LocalOffer as StampIcon,
  Save as SaveIcon,
  DeleteOutline as DeleteIcon,
  CenterFocusStrong as CalibrateIcon,
  AutoFixHigh as AutoDetectScaleIcon,
  Rule as RuleIcon,
  KeyboardReturn as UndoIcon,
  FileDownload as ExportExcelIcon,
  ChevronLeft as CollapsePanelIcon,
  ChevronRight as ExpandPanelIcon,
  SmartToy as AIReviewIcon,
  FitScreen as FitScreenIcon,
  PanTool as PanToolIcon,
  Add as ZoomCustomIcon,
  Percent as PercentIcon,
  Home as ResetViewIcon,
} from '@mui/icons-material';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { aiReviewBus } from '../events/aiReviewBus';
import { aiApi } from '../services/api';
import { cacheDrawing, getCachedDrawing } from '../utils/drawingCache';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type ToolKey = 'cursor' | 'pen' | 'line' | 'rectangle' | 'circle' | 'cloud' | 'arrow' | 'measure' | 'calibrate' | 'text' | 'stamp';

type ScopeKey = 'my' | 'published';

export type MeasurementTool = 'linear' | 'area' | 'volume' | 'count';

export interface TakeoffFormula {
  multiplier?: number | null;
  waste_percent?: number | null;
  depth?: number | null;
  depth_unit?: string | null;
  base_quantity?: number | null;
  calculated_quantity?: number | null;
}

export interface DrawingScale {
  id?: number;
  drawing_id?: number | null;
  project_id?: number | null;
  page_number: number;
  numerator: number;
  denominator: number;
  pixel_length: number;
  unit: string;
  calibrated: boolean;
  scale_label?: string | null;
  confidence_score?: number | null;
  detected?: boolean;
}

export interface CalibrationResult extends DrawingScale {
  confidence_score: number;
  consistency_score?: number;
  candidate_pixel_lengths?: number[];
  known_length?: number;
  line?: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null;
}

export interface TakeoffItem {
  id?: number;
  drawing_id?: number;
  project_id?: number;
  job_cost_code_id?: number | null;
  type: 'linear' | 'area' | 'count' | 'volume';
  quantity: number;
  unit?: string | null;
  description?: string | null;
  geometry: Record<string, any>;
  color: string;
  notes?: string | null;
  page_number: number;
  formula?: TakeoffFormula | null;
  created_by?: number | null;
  created_at?: string | null;
  job_cost_code?: {
    id?: number | null;
    code?: string | null;
    title?: string | null;
    base_job_cost_code_id?: number | null;
  } | null;
}

interface CostCodeOption {
  id: number;
  code: string;
  title: string;
}

interface MeasurementHistoryEntry {
  id: string;
  action: 'created' | 'updated' | 'deleted';
  item: TakeoffItem;
  previousItem?: TakeoffItem | null;
  timestamp: string;
}

interface ScaleLineCandidate {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  pixel_length: number;
  label: string;
}
type TakeoffPanelTab = 'summary' | 'history';

export interface DrawingRecord {
  id: number;
  project_id: number;
  sheet_number: string;
  title: string;
  revision: string;
  discipline: string;
  drawing_set: string;
  status: string;
  date_authorized?: string | null;
  date_received?: string | null;
  uploaded_at?: string | null;
  viewer_url: string;
  thumbnail_url: string;
}

interface DrawingViewerProps {
  open: boolean;
  drawing: DrawingRecord | null;
  onClose: () => void;
  focusTakeoffId?: number | null;
  focusTakeoffPage?: number | null;
}

const DrawingViewer: React.FC<DrawingViewerProps> = ({ open, drawing, onClose, focusTakeoffId = null, focusTakeoffPage = null }) => {
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewerPaneRef = useRef<HTMLDivElement | null>(null);
  const fabricCanvasRef = useRef<any>(null);
  const takeoffItemsRef = useRef<TakeoffItem[]>([]);
  const fabricLibRef = useRef<any>(null);
  const fabricInitPromiseRef = useRef<Promise<any> | null>(null);
  const pageMarkupMapRef = useRef<Map<number, any[]>>(new Map());
  const activeShapeRef = useRef<any>(null);
  const drawStartPointRef = useRef<{ x: number; y: number } | null>(null);
  const pendingCalibrationPixelsRef = useRef<number>(0);
  const calLineRef = useRef<any>(null);          // the live dimension line drawn on canvas
  const calDot1Ref = useRef<any>(null);          // red dot at point 1
  const calDot2Ref = useRef<any>(null);          // red dot at point 2
  const [calStep, setCalStep] = useState<0 | 1>(0); // 0=idle, 1=waiting for 2nd point
  const focusAppliedRef = useRef(false);
  // Polyline takeoff state (multi-point linear / area / volume)
  const polylinePointsRef = useRef<{ x: number; y: number }[]>([]);
  const polylineSegmentsRef = useRef<any[]>([]); // fabric Line objects drawn so far
  const polylinePreviewRef = useRef<any>(null);  // dashed preview segment to cursor
  const takeoffActiveRef = useRef<boolean>(false); // true while a polyline is in progress
  const [takeoffActive, setTakeoffActive] = useState(false);
  // Middle-mouse pan state
  const midPanActiveRef = useRef<boolean>(false);
  const midPanStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [loadingAnnotations, setLoadingAnnotations] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [panMode, setPanMode] = useState(false);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [tool, setTool] = useState<ToolKey>('cursor');
  const [scope, setScope] = useState<ScopeKey>('my');
  const [showMarkupPanel, setShowMarkupPanel] = useState<boolean>(() => {
    const saved = localStorage.getItem('drawingViewer.showMarkupPanel');
    return saved == null ? true : saved === 'true';
  });
  const [takeoffPanelTab, setTakeoffPanelTab] = useState<TakeoffPanelTab>('summary');
  const [saving, setSaving] = useState(false);
  const [savingMessage, setSavingMessage] = useState<string | null>(null);
  const [measurementTool, setMeasurementTool] = useState<MeasurementTool>('linear');
  const [drawingScales, setDrawingScales] = useState<Record<number, DrawingScale>>({});
  const [takeoffItems, setTakeoffItems] = useState<TakeoffItem[]>([]);
  const [selectedCostCode, setSelectedCostCode] = useState<number | ''>('');
  const [costCodes, setCostCodes] = useState<CostCodeOption[]>([]);
  const [calibrationModalOpen, setCalibrationModalOpen] = useState(false);
  // calDraft: realDist = the known real-world length the user types; unit = ft/in/m/mm/cm
  const [calDraft, setCalDraft] = useState<{ realDist: string; unit: string }>({ realDist: '', unit: 'ft' });
  const [importingTakeoffs, setImportingTakeoffs] = useState(false);
  const [exportingTakeoffs, setExportingTakeoffs] = useState(false);
  const [scaleDetectDialogOpen, setScaleDetectDialogOpen] = useState(false);
  const [scaleDetectDraft, setScaleDetectDraft] = useState<{ length: string; unit: string }>({ length: '20', unit: 'ft' });
  const [detectedScaleResult, setDetectedScaleResult] = useState<CalibrationResult | null>(null);
  const [measurementHistory, setMeasurementHistory] = useState<MeasurementHistoryEntry[]>([]);
  const [canvasTooltip, setCanvasTooltip] = useState<{ open: boolean; x: number; y: number; text: string }>({ open: false, x: 0, y: 0, text: '' });
  const [scaleLineCandidates, setScaleLineCandidates] = useState<ScaleLineCandidate[]>([]);
  const [selectedScaleLineIndex, setSelectedScaleLineIndex] = useState(0);
  // Controls loading indicator while capturing canvas for AI review
  const [aiReviewLoading, setAIReviewLoading] = useState(false);
  const [localAiStatus, setLocalAiStatus] = useState<'unknown' | 'running' | 'unreachable'>('unknown');

  // Check local AI availability once on mount so the Review button is disabled when unreachable
  useEffect(() => {
    aiApi.getStatus()
      .then((res) => {
        const s = res?.data?.local_ai?.status;
        setLocalAiStatus(s === 'running' ? 'running' : 'unreachable');
      })
      .catch(() => setLocalAiStatus('unreachable'));
  }, []);

  // Escape key → cancel any in-progress polyline takeoff and return to cursor
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && takeoffActiveRef.current) {
        e.preventDefault();
        const canvas = fabricCanvasRef.current;
        if (canvas) {
          if (polylinePreviewRef.current) { canvas.remove(polylinePreviewRef.current); polylinePreviewRef.current = null; }
          polylineSegmentsRef.current.forEach((s) => { try { canvas.remove(s); } catch (_) {} });
          polylineSegmentsRef.current = [];
          canvas.renderAll();
        }
        polylinePointsRef.current = [];
        takeoffActiveRef.current = false;
        setTakeoffActive(false);
        // Return to cursor tool
        void applyTool('cursor');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Prevent browser context menu on the overlay canvas while in measure mode
  useEffect(() => {
    const overlay = overlayCanvasRef.current;
    const prevent = (e: MouseEvent) => { if (tool === 'measure') e.preventDefault(); };
    overlay?.addEventListener('contextmenu', prevent);
    return () => overlay?.removeEventListener('contextmenu', prevent);
  }, [tool]);

  // Middle-mouse-button pan: press-and-hold button 1 (wheel) to pan the sheet
  // Also handles left-click drag when panMode is enabled
  useEffect(() => {
    const pane = viewerPaneRef.current;
    if (!pane) return;

    const startPan = (e: MouseEvent) => {
      e.preventDefault();
      midPanActiveRef.current = true;
      midPanStartRef.current = { x: e.clientX, y: e.clientY, ox: 0, oy: 0 };
      const inner = pane.querySelector('[data-pan-inner]') as HTMLElement | null;
      if (inner) {
        const m = inner.style.transform.match(/translate\(([\d.-]+)px,\s*([\d.-]+)px\)/);
        midPanStartRef.current.ox = m ? parseFloat(m[1]) : 0;
        midPanStartRef.current.oy = m ? parseFloat(m[2]) : 0;
      }
      pane.style.cursor = 'grabbing';
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 1) { startPan(e); return; } // middle mouse always pans
      if (e.button === 0 && panMode) startPan(e);   // left mouse only in pan mode
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!midPanActiveRef.current || !midPanStartRef.current) return;
      const dx = e.clientX - midPanStartRef.current.x;
      const dy = e.clientY - midPanStartRef.current.y;
      setPanOffset({ x: midPanStartRef.current.ox + dx, y: midPanStartRef.current.oy + dy });
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button !== 1 && !(e.button === 0 && panMode)) return;
      midPanActiveRef.current = false;
      midPanStartRef.current = null;
      pane.style.cursor = '';
    };

    const onAuxClick = (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); };

    pane.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    pane.addEventListener('auxclick', onAuxClick);
    return () => {
      pane.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      pane.removeEventListener('auxclick', onAuxClick);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, panMode]);

  const markupsForCurrentPage = useMemo(() => {
    const map = pageMarkupMapRef.current;
    return map.get(currentPage) || [];
  }, [currentPage]);

  const currentScale = useMemo<DrawingScale>(() => (
    drawingScales[currentPage] || {
      page_number: currentPage,
      numerator: 1,
      denominator: 1,
      pixel_length: 0,
      unit: 'ft',
      calibrated: false,
      scale_label: null,
    }
  ), [drawingScales, currentPage]);

  const takeoffsForCurrentPage = useMemo(
    () => takeoffItems.filter((item) => Number(item.page_number || 1) === currentPage),
    [takeoffItems, currentPage],
  );

  const groupedTakeoffs = useMemo(() => {
    const grouped: Record<string, { label: string; unit: string; total: number; items: TakeoffItem[] }> = {};
    takeoffItems.forEach((item) => {
      const key = `${String(item.job_cost_code_id || 'unassigned')}:${String(item.unit || '')}:${String(item.type || '')}`;
      const label = item.job_cost_code?.code
        ? `${item.job_cost_code.code}${item.job_cost_code?.title ? ` · ${item.job_cost_code.title}` : ''}`
        : `${item.type ? `${item.type.charAt(0).toUpperCase()}${item.type.slice(1)} ` : ''}Unassigned`;
      if (!grouped[key]) {
        grouped[key] = { label, unit: item.unit || '', total: 0, items: [] };
      }
      grouped[key].items.push(item);
      grouped[key].total += Number(item.quantity || 0);
      if (!grouped[key].unit && item.unit) grouped[key].unit = item.unit;
    });
    return Object.entries(grouped).sort((a, b) => a[1].label.localeCompare(b[1].label));
  }, [takeoffItems]);

  const grandTakeoffTotal = useMemo(
    () => takeoffItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    [takeoffItems],
  );

  const costCodeColorMap = useMemo(() => {
    const palette = ['#1D4ED8', '#9333EA', '#EA580C', '#047857', '#DC2626', '#0891B2', '#CA8A04', '#6D28D9', '#BE123C', '#2563EB'];
    const map: Record<number, string> = {};
    costCodes.forEach((code, index) => {
      map[code.id] = palette[index % palette.length];
    });
    return map;
  }, [costCodes]);

  const pushHistory = (entry: MeasurementHistoryEntry) => {
    setMeasurementHistory((prev) => {
      if (entry.action === 'updated' && prev.length > 0) {
        const first = prev[0];
        if (first.action === 'updated' && Number(first.item.id || 0) === Number(entry.item.id || 0)) {
          return [{ ...entry, id: first.id }, ...prev.slice(1)].slice(0, 5);
        }
      }
      return [entry, ...prev].slice(0, 5);
    });
  };

  const parseScaleLabel = (scale: DrawingScale) => {
    if (!scale?.calibrated) return 'Scale: Not calibrated';
    const label = scale.scale_label || `${Number(scale.numerator || 1)}" = ${Number(scale.denominator || 1)} ${scale.unit || 'ft'}`;
    const confidence = scale.confidence_score ? ` · ${Math.round(Number(scale.confidence_score) * 100)}%` : '';
    return `Scale: Calibrated (${label}${confidence})`;
  };

  const extractCanvasLineCandidates = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return [] as ScaleLineCandidate[];
    const objs = canvas.getObjects() || [];
    const candidates = objs
      .filter((obj: any) => obj?.type === 'line')
      .map((obj: any, index: number) => {
        const raw = obj.toObject(['x1', 'y1', 'x2', 'y2', 'pdfPoints']);
        const points = raw?.pdfPoints || raw;
        const x1 = Number(points?.x1 || 0);
        const y1 = Number(points?.y1 || 0);
        const x2 = Number(points?.x2 || 0);
        const y2 = Number(points?.y2 || 0);
        const pixel_length = Math.hypot(x2 - x1, y2 - y1);
        return {
          x1,
          y1,
          x2,
          y2,
          pixel_length,
          label: `Line ${index + 1} · ${pixel_length.toFixed(1)} px`,
        };
      })
      .filter((line) => Number.isFinite(line.x1) && Number.isFinite(line.y1) && Number.isFinite(line.x2) && Number.isFinite(line.y2) && line.pixel_length > 0)
      .sort((a, b) => b.pixel_length - a.pixel_length);
    return candidates;
  };

  const runAutoDetectScale = async (confirm = true) => {
    if (!drawing) return;
    const knownLength = Number(scaleDetectDraft.length || 0);
    if (!knownLength || knownLength <= 0) {
      setError('Enter a valid known real-world length before detecting scale.');
      return;
    }

    const candidates = extractCanvasLineCandidates();
    if (!candidates.length) {
      setError('Draw at least one straight line on the drawing before auto-detecting scale.');
      return;
    }

    const line = candidates[Math.max(0, Math.min(selectedScaleLineIndex, candidates.length - 1))];
    const response = await fetch(`/api/drawings/${drawing.id}/detect-scale`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        page_number: currentPage,
        known_length: knownLength,
        unit: scaleDetectDraft.unit,
        line,
        candidates,
        confirm,
      }),
    });
    const payload = await response.json();
    if (!response.ok || !payload?.success) {
      throw new Error(payload?.message || 'Failed to auto-detect drawing scale');
    }

    const result = payload?.data || {};
    const calibration = result?.calibration || {
      page_number: currentPage,
      numerator: Number(result?.numerator || 1),
      denominator: Number(result?.denominator || knownLength),
      pixel_length: Number(result?.pixel_length || 0),
      unit: String(result?.unit || scaleDetectDraft.unit || 'ft'),
      calibrated: Boolean(confirm),
      scale_label: result?.scale_label,
      confidence_score: Number(result?.confidence_score || 0),
      detected: true,
    };

    setDetectedScaleResult({
      ...calibration,
      confidence_score: Number(result?.confidence_score || calibration?.confidence_score || 0),
      consistency_score: typeof result?.consistency_score === 'number' ? Number(result.consistency_score) : undefined,
      candidate_pixel_lengths: Array.isArray(result?.candidate_pixel_lengths) ? result.candidate_pixel_lengths : undefined,
      known_length: Number(result?.known_length || knownLength),
      line: result?.line || line,
    } as CalibrationResult);

    if (confirm) {
      setDrawingScales((prev) => ({
        ...prev,
        [currentPage]: {
          ...prev[currentPage],
          ...calibration,
          calibrated: true,
          detected: true,
        },
      }));
      setCalDraft({
        realDist: String(calibration?.denominator || knownLength),
        unit: String(calibration?.unit || scaleDetectDraft.unit || 'ft'),
      });
      setSavingMessage(`Auto-scale applied: ${calibration?.scale_label || `${calibration?.numerator}" = ${calibration?.denominator} ${calibration?.unit}`} (${Math.round(Number(result?.confidence_score || 0) * 100)}% confidence)`);
      setScaleDetectDialogOpen(false);
    }
  };

  /**
   * Captures the current rendered PDF canvas page as a PNG data URL.
   * We composite pdfCanvasRef (the PDF background) and overlayCanvasRef
   * (fabric.js annotations) onto a temporary canvas so annotations are
   * included in the review image.
   */
  const captureDrawingPage = (): string | null => {
    const pdfCanvas = pdfCanvasRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    if (!pdfCanvas) return null;

    const offscreen = document.createElement('canvas');
    offscreen.width = pdfCanvas.width;
    offscreen.height = pdfCanvas.height;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(pdfCanvas, 0, 0);
    if (overlayCanvas && overlayCanvas.width > 0 && overlayCanvas.height > 0) {
      ctx.drawImage(overlayCanvas, 0, 0);
    }
    return offscreen.toDataURL('image/png');
  };

  /**
   * "Review with Local AI" quick action.
   * Captures the current canvas, fires an aiReviewBus event that ChatBot
   * picks up to open, pre-populate images, and auto-send the review prompt.
   */
  const handleReviewWithAI = async () => {
    if (!drawing) return;
    setAIReviewLoading(true);
    setSavingMessage('Capturing drawing for AI review…');
    try {
      const dataUrl = captureDrawingPage();
      if (!dataUrl) throw new Error('Could not capture canvas');

      const drawingLabel = `${drawing.sheet_number || 'Sheet'} – ${drawing.title || 'Drawing'}`;
      const userMessage =
        `Please review ${drawingLabel} (page ${currentPage}) for compliance with the ` +
        '2025/2026 California Building Code (CBC), ADA Accessibility Standards, Title 24 Energy Code, ' +
        'egress requirements, fire separations, structural integrity, and common coordination conflicts.';

      aiReviewBus.emit({ dataUrl, drawingLabel, userMessage, drawingId: drawing.id });
      setSavingMessage('AI review opened – check the chatbot panel.');
    } catch (err: any) {
      setError(err?.message || 'Failed to capture drawing for AI review');
    } finally {
      setAIReviewLoading(false);
    }
  };

  const refreshScaleLineCandidates = () => {
    const nextCandidates = extractCanvasLineCandidates();
    setScaleLineCandidates(nextCandidates);
    setSelectedScaleLineIndex((prev) => {

      if (!nextCandidates.length) return 0;
      return Math.max(0, Math.min(prev, nextCandidates.length - 1));
    });
  };

  const exportTakeoffsToExcel = async () => {
    if (!drawing) return;
    setExportingTakeoffs(true);
    setError(null);
    try {
      await saveTakeoffs();
      const response = await fetch(`/api/drawings/${drawing.id}/takeoffs/export.xlsx`, { headers: authHeaders });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload?.message || 'Failed to export takeoffs');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${drawing.sheet_number || 'drawing'}_takeoffs.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setSavingMessage('Takeoff Excel export ready.');
    } catch (err: any) {
      setError(err?.message || 'Failed to export takeoffs');
    } finally {
      setExportingTakeoffs(false);
    }
  };

  const undoLastMeasurementAction = async () => {
    const latest = measurementHistory[0];
    if (!latest) return;

    if (latest.action === 'created') {
      const targetId = Number(latest.item.id || 0);
      setTakeoffItems((prev) => prev.filter((item) => Number(item.id || 0) !== targetId));
      const canvas = fabricCanvasRef.current;
      if (canvas) {
        const obj = canvas.getObjects().find((o: any) => Number(o?.get?.('takeoffId')) === targetId);
        if (obj) {
          canvas.remove(obj);
          canvas.renderAll();
        }
      }
    } else if (latest.action === 'deleted') {
      setTakeoffItems((prev) => [...prev, latest.item]);
      loadCurrentPageObjects();
    } else if (latest.action === 'updated' && latest.previousItem) {
      setTakeoffItems((prev) => prev.map((item) => (Number(item.id || 0) === Number(latest.item.id || 0) ? latest.previousItem! : item)));
      loadCurrentPageObjects();
    }
    setMeasurementHistory((prev) => prev.slice(1));
    setSavingMessage('Undid latest takeoff change.');
  };

  const authHeaders = useMemo(() => {
    const token = localStorage.getItem('token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  useEffect(() => {
    takeoffItemsRef.current = takeoffItems;
  }, [takeoffItems]);

  useEffect(() => {
    localStorage.setItem('drawingViewer.showMarkupPanel', String(showMarkupPanel));
  }, [showMarkupPanel]);

  const getFabricConstructors = () => {
    const F = fabricLibRef.current || {};
    return {
      Canvas: F.Canvas || F.default?.Canvas,
      PencilBrush: F.PencilBrush || F.default?.PencilBrush,
      Circle: F.Circle || F.default?.Circle,
      Rect: F.Rect || F.default?.Rect,
      Ellipse: F.Ellipse || F.default?.Ellipse,
      Line: F.Line || F.default?.Line,
      Triangle: F.Triangle || F.default?.Triangle,
      Group: F.Group || F.default?.Group,
      IText: F.IText || F.default?.IText,
    };
  };

  const distanceBetween = (x1: number, y1: number, x2: number, y2: number) => Math.sqrt(((x2 - x1) ** 2) + ((y2 - y1) ** 2));

  const LINEAR_UNIT_FACTORS: Record<string, number> = {
    mm: 0.001,
    cm: 0.01,
    m: 1,
    in: 0.0254,
    ft: 0.3048,
    yd: 0.9144,
  };

  const calibratedUnitsPerPixel = (scale: DrawingScale) => {
    if (!scale.calibrated || !scale.pixel_length || scale.pixel_length <= 0) return 0;
    return Number(scale.denominator || 0) / Number(scale.pixel_length || 1);
  };

  const measurementTypeLabel = (value: MeasurementTool | TakeoffItem['type']) => {
    if (value === 'linear') return 'Linear';
    if (value === 'area') return 'Area';
    if (value === 'volume') return 'Volume';
    if (value === 'count') return 'Count';
    return 'Takeoff';
  };

  const areaUnitLabel = (unit: string) => {
    if (!unit) return 'sq units';
    if (unit === 'ft') return 'sq ft';
    if (unit === 'm') return 'sq m';
    if (unit === 'yd') return 'sq yd';
    return `sq ${unit}`;
  };

  const volumeUnitLabel = (unit: string) => {
    if (!unit) return 'cu units';
    if (unit === 'ft') return 'cu ft';
    if (unit === 'm') return 'cu m';
    if (unit === 'yd') return 'cu yd';
    return `cu ${unit}`;
  };

  const convertLinearValue = (value: number, fromUnit?: string | null, toUnit?: string | null) => {
    const normalizedFrom = String(fromUnit || '').trim().toLowerCase();
    const normalizedTo = String(toUnit || '').trim().toLowerCase();
    if (!normalizedFrom || !normalizedTo || normalizedFrom === normalizedTo) return value;
    const fromFactor = LINEAR_UNIT_FACTORS[normalizedFrom];
    const toFactor = LINEAR_UNIT_FACTORS[normalizedTo];
    if (!fromFactor || !toFactor) return value;
    return (value * fromFactor) / toFactor;
  };

  const normalizeFormula = (formula?: TakeoffFormula | null, fallbackUnit?: string | null): Required<TakeoffFormula> => ({
    multiplier: Number(formula?.multiplier ?? 1) || 1,
    waste_percent: Number(formula?.waste_percent ?? 0) || 0,
    depth: Number(formula?.depth ?? 1) || 1,
    depth_unit: String(formula?.depth_unit || fallbackUnit || 'ft'),
    base_quantity: Number(formula?.base_quantity ?? 0) || 0,
    calculated_quantity: Number(formula?.calculated_quantity ?? 0) || 0,
  });

  const isGenericTakeoffDescription = (description?: string | null, type?: string | null) => {
    const text = String(description || '').trim().toLowerCase();
    return !text || text === `${String(type || '').toLowerCase()} takeoff` || text === 'count takeoff';
  };

  const buildTakeoffDescription = (item: Partial<TakeoffItem>, quantity: number, unit: string) => {
    const costCode = item.job_cost_code?.code || costCodes.find((code) => code.id === Number(item.job_cost_code_id || 0))?.code;
    const title = item.job_cost_code?.title || costCodes.find((code) => code.id === Number(item.job_cost_code_id || 0))?.title;
    const base = costCode ? `${costCode}${title ? ` · ${title}` : ''}` : measurementTypeLabel(item.type || 'count');
    const pagePart = `Page ${Number(item.page_number || currentPage)}`;
    return `${base} · ${quantity.toFixed(2).replace(/\.00$/, '')} ${unit} · ${pagePart}`;
  };

  const calculateTakeoffMetrics = (kind: TakeoffItem['type'], geometry: Record<string, any>, pageNumber: number, formulaInput?: TakeoffFormula | null) => {
    const scale = drawingScales[pageNumber] || currentScale;
    const unitsPerPixel = calibratedUnitsPerPixel(scale);
    const formula = normalizeFormula(formulaInput, scale.unit);
    let baseQuantity = 1;
    let quantity = 1;
    let unit = 'ea';

    if (kind === 'linear') {
      const points = geometry?.pdfPoints || geometry || {};
      const pixelDistance = distanceBetween(Number(points.x1 || geometry?.x1 || 0), Number(points.y1 || geometry?.y1 || 0), Number(points.x2 || geometry?.x2 || 0), Number(points.y2 || geometry?.y2 || 0));
      baseQuantity = unitsPerPixel > 0 ? pixelDistance * unitsPerPixel : pixelDistance;
      quantity = baseQuantity * formula.multiplier;
      unit = scale.calibrated ? scale.unit : 'px';
    } else if (kind === 'area' || kind === 'volume') {
      const width = Math.abs(Number((geometry?.width || 0) * (geometry?.scaleX || 1)));
      const height = Math.abs(Number((geometry?.height || 0) * (geometry?.scaleY || 1)));
      const areaPixels = width * height;
      const areaQuantity = unitsPerPixel > 0 ? areaPixels * unitsPerPixel * unitsPerPixel : areaPixels;
      baseQuantity = areaQuantity;
      quantity = areaQuantity * formula.multiplier * (1 + (formula.waste_percent / 100));
      unit = scale.calibrated ? areaUnitLabel(scale.unit) : 'sq px';

      if (kind === 'volume') {
        const normalizedDepth = scale.calibrated
          ? convertLinearValue(formula.depth, formula.depth_unit, scale.unit)
          : formula.depth;
        quantity = quantity * normalizedDepth;
        unit = scale.calibrated ? volumeUnitLabel(scale.unit) : 'cu px';
      }
    } else if (kind === 'count') {
      baseQuantity = 1;
      quantity = formula.multiplier;
      unit = 'ea';
    }

    return {
      quantity: Number(quantity.toFixed(4)),
      unit,
      formula: {
        ...formula,
        base_quantity: Number(baseQuantity.toFixed(4)),
        calculated_quantity: Number(quantity.toFixed(4)),
      },
    };
  };

  const updateCanvasTakeoffMetadata = (itemId: number | undefined, updates: Record<string, any>) => {
    if (!itemId) return;
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const target = canvas.getObjects().find((obj: any) => Number(obj?.get?.('takeoffId')) === Number(itemId));
    if (!target) return;
    target.set(updates);
    canvas.renderAll();
  };

  const applyTakeoffItemUpdate = (itemId: number | undefined, updater: (item: TakeoffItem) => TakeoffItem) => {
    if (!itemId) return;
    setTakeoffItems((prev) => prev.map((item) => {
      if (Number(item.id) !== Number(itemId)) return item;
      const previousItem = { ...item };
      const next = updater(item);
      pushHistory({
        id: `${Date.now()}-${Math.random()}`,
        action: 'updated',
        item: { ...next },
        previousItem,
        timestamp: new Date().toISOString(),
      });
      return next;
    }));
    setSavingMessage((prev) => prev ?? 'Unsaved changes');
  };

  const syncTakeoffFromCanvasObject = (obj: any) => {
    const takeoffId = Number(obj?.get?.('takeoffId') || obj?.takeoffId || 0);
    if (!takeoffId) return;
    const raw = obj.toObject(['takeoffId', 'usisKind', 'measurementType', 'color', 'job_cost_code_id', 'page_number', 'pdfZoom', 'pdfPoints', 'left', 'top', 'width', 'height', 'scaleX', 'scaleY', 'radius', 'stroke', 'fill', 'angle', 'x1', 'y1', 'x2', 'y2', 'formula']);
    setTakeoffItems((prev) => prev.map((item) => (
      Number(item.id) === takeoffId
        ? (() => {
            const metrics = calculateTakeoffMetrics(item.type, raw, Number(item.page_number || currentPage), item.formula || raw.formula);
            return {
              ...item,
              quantity: metrics.quantity,
              unit: metrics.unit,
              formula: metrics.formula,
              geometry: { ...raw, formula: metrics.formula },
              color: raw.color || item.color,
              description: isGenericTakeoffDescription(item.description, item.type)
                ? buildTakeoffDescription(item, metrics.quantity, metrics.unit)
                : item.description,
            };
          })()
        : item
    )));
    setSavingMessage((prev) => prev ?? 'Unsaved changes');
  };

  const enrichTakeoffGeometry = (item: TakeoffItem) => ({
    ...(item.geometry || {}),
    usisKind: 'takeoff',
    takeoffId: item.id,
    measurementType: item.type,
    color: item.color,
    job_cost_code_id: item.job_cost_code_id,
    page_number: item.page_number,
    formula: item.formula || item.geometry?.formula,
  });

  const disposeFabricCanvas = () => {
    fabricInitPromiseRef.current = null;
    if (fabricCanvasRef.current) {
      try { fabricCanvasRef.current.dispose(); } catch (_) {}
      fabricCanvasRef.current = null;
    }
  };

  const ensureFabricCanvas = (): Promise<any> => {
    // Already ready — return immediately.
    if (fabricCanvasRef.current) return Promise.resolve(fabricCanvasRef.current);
    // In-flight init — return the same promise so concurrent callers share one init.
    if (fabricInitPromiseRef.current) return fabricInitPromiseRef.current;

    const initPromise = (async () => {
      const fabricModule = await import('fabric');
      fabricLibRef.current = fabricModule;

      // Re-check after the async gap — a concurrent caller may have finished first.
      if (fabricCanvasRef.current) return fabricCanvasRef.current;

      const { Canvas, PencilBrush } = getFabricConstructors();
      if (!Canvas || !overlayCanvasRef.current) {
        throw new Error('Fabric canvas initialization failed.');
      }

      // If a stale .canvas-container wrapper is still around the overlay element
      // (from an un-disposed previous instance), move the raw <canvas> back out.
      const parent = overlayCanvasRef.current.parentElement;
      if (parent?.classList.contains('canvas-container')) {
        try {
          const grandParent = parent.parentElement;
          if (grandParent) {
            grandParent.insertBefore(overlayCanvasRef.current, parent);
            grandParent.removeChild(parent);
          }
        } catch (_) {}
      }

      const fCanvas = new Canvas(overlayCanvasRef.current, {
        selection: true,
        preserveObjectStacking: true,
      });

      if (PencilBrush) {
        fCanvas.freeDrawingBrush = new PencilBrush(fCanvas);
        fCanvas.freeDrawingBrush.width = 2;
        fCanvas.freeDrawingBrush.color = '#1D4ED8';
      }

      fCanvas.on('object:added', () => {
        if (!fCanvas.__skipPersist) persistCurrentPageObjects();
      });
      fCanvas.on('object:modified', (evt: any) => {
        const target = evt?.target;
        if (target?.get?.('usisKind') === 'takeoff') syncTakeoffFromCanvasObject(target);
        persistCurrentPageObjects();
      });
      fCanvas.on('object:removed', () => persistCurrentPageObjects());
      fCanvas.on('mouse:over', (evt: any) => {
        const target = evt?.target;
        if (target?.get?.('usisKind') !== 'takeoff') return;
        const takeoffId = Number(target?.get?.('takeoffId') || 0);
        const item = takeoffItemsRef.current.find((x) => Number(x.id || 0) === takeoffId);
        if (!item) return;
        const pointer = fCanvas.getPointer(evt.e);
        setCanvasTooltip({
          open: true,
          x: pointer.x,
          y: pointer.y,
          text: `${item.quantity.toFixed(2)} ${item.unit || ''} · ${item.description || measurementTypeLabel(item.type)}`,
        });
      });
      fCanvas.on('mouse:move', (evt: any) => {
        setCanvasTooltip((prev) => {
          if (!prev.open) return prev;
          const pointer = fCanvas.getPointer(evt.e);
          return { ...prev, x: pointer.x, y: pointer.y };
        });
      });
      fCanvas.on('mouse:out', () => {
        setCanvasTooltip((prev) => ({ ...prev, open: false }));
      });

      fabricCanvasRef.current = fCanvas;
      fabricInitPromiseRef.current = null; // lock released
      return fCanvas;
    })();

    fabricInitPromiseRef.current = initPromise;
    return initPromise;
  };

  const persistCurrentPageObjects = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const json = canvas.toJSON();
    const objects = Array.isArray(json?.objects)
      ? json.objects.filter((obj: any) => obj?.usisKind !== 'takeoff')
      : [];
    pageMarkupMapRef.current.set(currentPage, objects);
    setSavingMessage((prev) => prev ?? 'Unsaved changes');
  };

  const loadCurrentPageObjects = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const objects = pageMarkupMapRef.current.get(currentPage) || [];
    const takeoffObjects = takeoffsForCurrentPage.map((item) => enrichTakeoffGeometry(item));
    canvas.__skipPersist = true;
    canvas.loadFromJSON({ objects: [...objects, ...takeoffObjects] }, () => {
      canvas.getObjects().forEach((obj: any) => {
        const isTakeoff = obj?.get?.('usisKind') === 'takeoff';
        if (isTakeoff) {
          obj.set({
            selectable: true,
            evented: true,
            stroke: obj.stroke || obj.color || '#3b82f6',
            fill: obj.type === 'circle' ? 'rgba(59,130,246,0.10)' : obj.fill,
          });
        }
      });
      canvas.__skipPersist = false;
      canvas.renderAll();

      const focusId = Number(focusTakeoffId || 0);
      if (focusId && !focusAppliedRef.current) {
        const target = canvas.getObjects().find((obj: any) => Number(obj?.get?.('takeoffId')) === focusId);
        if (target) {
          canvas.setActiveObject?.(target);
          const bounds = target.getBoundingRect?.(true, true) || target.getBoundingRect?.() || null;
          const pane = viewerPaneRef.current;
          if (bounds && pane) {
            const centerX = (bounds.left || 0) + ((bounds.width || 0) / 2);
            const centerY = (bounds.top || 0) + ((bounds.height || 0) / 2);
            setPanOffset({
              x: (pane.clientWidth / 2) - centerX,
              y: (pane.clientHeight / 2) - centerY,
            });
          }
          focusAppliedRef.current = true;
        }
      }
    });
  };

  const upsertLocalTakeoff = (item: TakeoffItem) => {
    setTakeoffItems((prev) => {
      const localId = item.id ?? -(Date.now() + Math.floor(Math.random() * 1000));
      const nextItem = { ...item, id: localId };
      const exists = prev.some((x) => Number(x.id) === Number(localId));
      return exists
        ? prev.map((x) => (Number(x.id) === Number(localId) ? nextItem : x))
        : [...prev, nextItem];
    });
    setSavingMessage((prev) => prev ?? 'Unsaved changes');
  };

  const createTakeoffFromObject = (obj: any, kind: 'linear' | 'area' | 'volume' | 'count') => {
    const raw = obj.toObject(['left', 'top', 'width', 'height', 'scaleX', 'scaleY', 'radius', 'stroke', 'fill', 'angle', 'x1', 'y1', 'x2', 'y2', 'usisPolylinePoints']);
    const assignedColor = selectedCostCode ? costCodeColorMap[Number(selectedCostCode)] : undefined;
    const baseColor = assignedColor || raw.stroke || raw.fill || '#3b82f6';
    const formula = normalizeFormula(undefined, currentScale.unit);

    if (kind === 'linear') {
      const polyPts: { x: number; y: number }[] = obj.usisPolylinePoints || raw.usisPolylinePoints || [];
      if (polyPts.length >= 2) {
        // Total pixel distance across all segments
        let totalDist = 0;
        for (let i = 1; i < polyPts.length; i++) {
          totalDist += distanceBetween(polyPts[i - 1].x, polyPts[i - 1].y, polyPts[i].x, polyPts[i].y);
        }
        raw.pdfPoints = { x1: 0, y1: 0, x2: totalDist, y2: 0 }; // encode total as horizontal distance
      } else {
        raw.pdfPoints = {
          x1: Number(obj.x1 ?? 0),
          y1: Number(obj.y1 ?? 0),
          x2: Number(obj.x2 ?? 0),
          y2: Number(obj.y2 ?? 0),
        };
      }
    }

    if ((kind === 'area' || kind === 'volume') && obj.usisPolylinePoints) {
      const polyPts: { x: number; y: number }[] = obj.usisPolylinePoints;
      if (polyPts.length >= 3) {
        // Shoelace formula for polygon area in pixels
        let area = 0;
        for (let i = 0; i < polyPts.length; i++) {
          const j = (i + 1) % polyPts.length;
          area += polyPts[i].x * polyPts[j].y;
          area -= polyPts[j].x * polyPts[i].y;
        }
        const pixelArea = Math.abs(area) / 2;
        // Encode as rect with equivalent area (width=sqrt, height=sqrt so w*h = pixelArea)
        const side = Math.sqrt(pixelArea);
        raw.width = side;
        raw.height = side;
        raw.scaleX = 1;
        raw.scaleY = 1;
      }
    }

    const metrics = calculateTakeoffMetrics(kind, raw, currentPage, formula);

    const localId = -(Date.now() + Math.floor(Math.random() * 1000));
    obj.set({
      usisKind: 'takeoff',
      takeoffId: localId,
      measurementType: kind,
      color: baseColor,
      job_cost_code_id: selectedCostCode || null,
      page_number: currentPage,
      formula: metrics.formula,
    });

    const matchedCostCode = selectedCostCode ? costCodes.find((cc) => cc.id === Number(selectedCostCode)) : null;
    const nextItem: TakeoffItem = {
      id: localId,
      drawing_id: drawing?.id,
      project_id: drawing?.project_id,
      job_cost_code_id: selectedCostCode ? Number(selectedCostCode) : null,
      type: kind,
      quantity: metrics.quantity,
      unit: metrics.unit,
      description: '',
      geometry: { ...obj.toObject(['takeoffId', 'usisKind', 'measurementType', 'color', 'job_cost_code_id', 'page_number', 'pdfPoints', 'left', 'top', 'width', 'height', 'scaleX', 'scaleY', 'radius', 'stroke', 'fill', 'angle', 'x1', 'y1', 'x2', 'y2']), formula: metrics.formula },
      formula: metrics.formula,
      color: baseColor,
      page_number: currentPage,
      job_cost_code: matchedCostCode ? {
        id: matchedCostCode.id,
        code: matchedCostCode.code,
        title: matchedCostCode.title,
      } : null,
    };
    nextItem.description = buildTakeoffDescription({ ...nextItem, description: null }, metrics.quantity, metrics.unit);

    upsertLocalTakeoff(nextItem);
    pushHistory({
      id: `${Date.now()}-${Math.random()}`,
      action: 'created',
      item: { ...nextItem },
      timestamp: new Date().toISOString(),
    });
  };

  const applyTool = async (nextTool: ToolKey) => {
    setTool(nextTool);
    const canvas = await ensureFabricCanvas();
    canvas.isDrawingMode = nextTool === 'pen';
    canvas.selection = nextTool === 'cursor';
    activeShapeRef.current = null;
    drawStartPointRef.current = null;

    // Always clean up any in-progress polyline when switching tools
    if (polylinePreviewRef.current) { canvas.remove(polylinePreviewRef.current); polylinePreviewRef.current = null; }
    if (takeoffActiveRef.current && nextTool !== 'measure') {
      polylineSegmentsRef.current.forEach((s) => { try { canvas.remove(s); } catch (_) {} });
      polylineSegmentsRef.current = [];
      polylinePointsRef.current = [];
      takeoffActiveRef.current = false;
      setTakeoffActive(false);
      canvas.renderAll();
    }

    if (nextTool === 'cursor' || nextTool === 'pen') {
      canvas.off('mouse:down');
      canvas.off('mouse:move');
      canvas.off('mouse:up');
      return;
    }

    const { Rect, Ellipse, Line, Triangle, Group, IText, Circle } = getFabricConstructors();

    canvas.off('mouse:down');
    canvas.off('mouse:move');
    canvas.off('mouse:up');

    if (nextTool === 'measure' && measurementTool !== 'count' && !currentScale.calibrated) {
      // Prompt to set scale first if not calibrated
      setCalDraft({ realDist: '', unit: 'ft' });
      setCalibrationModalOpen(true);
    }

    canvas.on('mouse:down', (opt: any) => {
      // Ignore middle-mouse (button 1) — reserved for panning
      if (opt.e.button === 1) return;

      const point = canvas.getPointer(opt.e);

      if (nextTool === 'calibrate' && Line && Circle) {
        // Place a red dot at point 1 and start drawing the calibration line
        if (calDot1Ref.current) { canvas.remove(calDot1Ref.current); calDot1Ref.current = null; }
        if (calDot2Ref.current) { canvas.remove(calDot2Ref.current); calDot2Ref.current = null; }
        if (calLineRef.current) { canvas.remove(calLineRef.current); calLineRef.current = null; }
        const dot1 = new Circle({
          left: point.x - 7, top: point.y - 7,
          radius: 7, fill: '#EF4444', stroke: '#fff', strokeWidth: 2,
          selectable: false, evented: false, originX: 'left', originY: 'top',
        });
        canvas.add(dot1);
        calDot1Ref.current = dot1;
        const line = new Line([point.x, point.y, point.x, point.y], {
          stroke: '#EF4444', strokeWidth: 2.5, selectable: false, evented: false,
          strokeDashArray: [10, 6],
        });
        canvas.add(line);
        calLineRef.current = line;
        activeShapeRef.current = line;
        drawStartPointRef.current = point;
        setCalStep(1);
        canvas.renderAll();
        return;
      }

      if (nextTool === 'measure' && (measurementTool === 'linear' || measurementTool === 'area' || measurementTool === 'volume') && Line) {
        if (!currentScale.calibrated) {
          setCalibrationModalOpen(true);
          return;
        }

        // Right-click (button 2) → finish polyline
        if (opt.e.button === 2) {
          opt.e.preventDefault();
          const pts = polylinePointsRef.current;
          if (pts.length >= 2) {
            // Remove preview segment
            if (polylinePreviewRef.current) { canvas.remove(polylinePreviewRef.current); polylinePreviewRef.current = null; }
            // Build a composite shape: use the first segment line to drive createTakeoffFromObject
            // We encode all points into the line's custom property
            const firstSeg = polylineSegmentsRef.current[0];
            if (firstSeg) {
              firstSeg.set({ usisPolylinePoints: pts, x1: pts[0].x, y1: pts[0].y, x2: pts[pts.length - 1].x, y2: pts[pts.length - 1].y });
              // For area types close the polygon
              if ((measurementTool === 'area' || measurementTool === 'volume') && pts.length >= 3 && Line) {
                const closingLine = new Line([pts[pts.length - 1].x, pts[pts.length - 1].y, pts[0].x, pts[0].y], { stroke: '#7C3AED', strokeWidth: 2, selectable: false, evented: false });
                canvas.add(closingLine);
                polylineSegmentsRef.current.push(closingLine);
              }
              createTakeoffFromObject(firstSeg, measurementTool);
            }
          }
          // Reset polyline state
          polylineSegmentsRef.current.forEach((s) => { try { canvas.remove(s); } catch (_) {} });
          polylineSegmentsRef.current = [];
          polylinePointsRef.current = [];
          takeoffActiveRef.current = false;
          setTakeoffActive(false);
          canvas.renderAll();
          return;
        }

        // Left-click → add a point
        if (polylinePointsRef.current.length === 0) {
          // First point – start polyline
          takeoffActiveRef.current = true;
          setTakeoffActive(true);
          polylinePointsRef.current = [point];
        } else {
          // Subsequent point – draw committed segment from previous to this point
          const prev = polylinePointsRef.current[polylinePointsRef.current.length - 1];
          const seg = new Line([prev.x, prev.y, point.x, point.y], { stroke: '#7C3AED', strokeWidth: 2, selectable: false, evented: false });
          canvas.add(seg);
          polylineSegmentsRef.current.push(seg);
          polylinePointsRef.current = [...polylinePointsRef.current, point];
          // Remove old preview
          if (polylinePreviewRef.current) { canvas.remove(polylinePreviewRef.current); polylinePreviewRef.current = null; }
        }
        canvas.renderAll();
        return;
      }

      if (nextTool === 'measure' && measurementTool === 'count' && Circle && IText && Group) {
        const circle = new Circle({ radius: 10, fill: '#EF4444', left: 0, top: 0, originX: 'center', originY: 'center' });
        const text = new IText(String(takeoffItems.length + 1), { fontSize: 11, fill: '#FFFFFF', originX: 'center', originY: 'center', editable: false, selectable: false });
        const group = new Group([circle, text], { left: point.x, top: point.y });
        canvas.add(group);
        createTakeoffFromObject(group, 'count');
        return;
      }

      if (nextTool === 'text' && IText) {
        const text = new IText('Text', {
          left: point.x,
          top: point.y,
          fontSize: 16,
          fill: '#0F172A',
        });
        canvas.add(text);
        return;
      }

      if (nextTool === 'stamp' && IText) {
        const stamp = new IText('APPROVED', {
          left: point.x,
          top: point.y,
          fontSize: 18,
          fill: '#047857',
          fontWeight: '700',
        });
        canvas.add(stamp);
        return;
      }

      if (nextTool === 'rectangle' && Rect) {
        canvas.add(
          new Rect({
            left: point.x,
            top: point.y,
            width: 150,
            height: 80,
            fill: 'rgba(59,130,246,0.08)',
            stroke: '#2563EB',
            strokeWidth: 2,
          })
        );
        return;
      }

      if (nextTool === 'circle' && Ellipse) {
        canvas.add(
          new Ellipse({
            left: point.x,
            top: point.y,
            rx: 70,
            ry: 45,
            fill: 'rgba(245,158,11,0.10)',
            stroke: '#D97706',
            strokeWidth: 2,
          })
        );
        return;
      }

      if (nextTool === 'cloud' && Ellipse) {
        canvas.add(
          new Ellipse({
            left: point.x,
            top: point.y,
            rx: 84,
            ry: 52,
            fill: 'rgba(147,197,253,0.10)',
            stroke: '#1D4ED8',
            strokeWidth: 2,
            strokeDashArray: [6, 5],
          })
        );
        return;
      }

      if (nextTool === 'line' && Line) {
        canvas.add(
          new Line([point.x, point.y, point.x + 160, point.y], {
            stroke: '#0F172A',
            strokeWidth: 2,
          })
        );
        return;
      }

      if (nextTool === 'measure' && Line && IText && Group) {
        const length = 160;
        const line = new Line([0, 0, length, 0], {
          stroke: '#0F172A',
          strokeWidth: 2,
        });
        const label = new IText(`${length.toFixed(0)} px`, {
          left: length / 2 - 22,
          top: -22,
          fontSize: 12,
          fill: '#0F172A',
          editable: false,
          selectable: false,
        });
        const group = new Group([line, label], {
          left: point.x,
          top: point.y,
        });
        canvas.add(group);
        return;
      }

      if (nextTool === 'arrow' && Line && Triangle && Group) {
        const line = new Line([0, 0, 150, 0], { stroke: '#DC2626', strokeWidth: 2 });
        const head = new Triangle({ left: 150, top: -6, width: 14, height: 14, fill: '#DC2626', angle: 90 });
        const arrow = new Group([line, head], { left: point.x, top: point.y });
        canvas.add(arrow);
      }
    });

    canvas.on('mouse:move', (opt: any) => {
      // Polyline preview: show dashed line from last committed point to cursor
      if (nextTool === 'measure' && takeoffActiveRef.current && polylinePointsRef.current.length >= 1 && Line) {
        const point = canvas.getPointer(opt.e);
        const prev = polylinePointsRef.current[polylinePointsRef.current.length - 1];
        if (polylinePreviewRef.current) {
          polylinePreviewRef.current.set({ x2: point.x, y2: point.y });
        } else {
          const preview = new Line([prev.x, prev.y, point.x, point.y], {
            stroke: '#7C3AED',
            strokeWidth: 1.5,
            strokeDashArray: [6, 4],
            selectable: false,
            evented: false,
            opacity: 0.7,
          });
          canvas.add(preview);
          polylinePreviewRef.current = preview;
        }
        canvas.renderAll();
        return;
      }

      if (!activeShapeRef.current || !drawStartPointRef.current) return;
      const point = canvas.getPointer(opt.e);
      const start = drawStartPointRef.current;
      const shape = activeShapeRef.current;

      if (shape.type === 'line') {
        shape.set({ x2: point.x, y2: point.y });
      } else if (shape.type === 'rect') {
        shape.set({
          left: Math.min(start.x, point.x),
          top: Math.min(start.y, point.y),
          width: Math.abs(point.x - start.x),
          height: Math.abs(point.y - start.y),
        });
      }
      canvas.renderAll();
    });

    canvas.on('mouse:up', async () => {
      // Polyline mode: mouse:up is handled entirely by mouse:down (left=add, right=finish)
      if (nextTool === 'measure' && (measurementTool === 'linear' || measurementTool === 'area' || measurementTool === 'volume')) {
        return;
      }

      const shape = activeShapeRef.current;
      if (!shape) return;
      activeShapeRef.current = null;
      drawStartPointRef.current = null;

      if (nextTool === 'calibrate') {
        const dist = distanceBetween(Number(shape.x1 || 0), Number(shape.y1 || 0), Number(shape.x2 || 0), Number(shape.y2 || 0));
        // Too short — likely an accidental click, reset
        if (dist < 8) {
          canvas.remove(shape);
          if (calDot1Ref.current) { canvas.remove(calDot1Ref.current); calDot1Ref.current = null; }
          calLineRef.current = null;
          setCalStep(0);
          canvas.renderAll();
          return;
        }
        pendingCalibrationPixelsRef.current = dist;
        // Add red dot at point 2
        const { Circle: FCircle } = getFabricConstructors();
        if (FCircle) {
          if (calDot2Ref.current) { canvas.remove(calDot2Ref.current); calDot2Ref.current = null; }
          const dot2 = new FCircle({
            left: Number(shape.x2 || 0) - 7, top: Number(shape.y2 || 0) - 7,
            radius: 7, fill: '#EF4444', stroke: '#fff', strokeWidth: 2,
            selectable: false, evented: false, originX: 'left', originY: 'top',
          });
          canvas.add(dot2);
          calDot2Ref.current = dot2;
        }
        canvas.renderAll();
        setCalStep(0);
        // Auto-save immediately using the distance already entered in calDraft
        saveCalibration()
          .then(() => applyTool('cursor'))
          .catch((err: any) => setError(err?.message || 'Failed to save calibration'));
        return;
      }

      if (nextTool === 'measure') {
        createTakeoffFromObject(shape, measurementTool);
      }
    });

    // Double-click → finish the in-progress polyline (same logic as right-click finish)
    canvas.on('mouse:dblclick', () => {
      if (nextTool !== 'measure') return;
      if (!(measurementTool === 'linear' || measurementTool === 'area' || measurementTool === 'volume')) return;
      const pts = polylinePointsRef.current;
      if (pts.length < 2) return;
      if (polylinePreviewRef.current) { canvas.remove(polylinePreviewRef.current); polylinePreviewRef.current = null; }
      if ((measurementTool === 'area' || measurementTool === 'volume') && pts.length >= 3 && Line) {
        const closingLine = new Line([pts[pts.length - 1].x, pts[pts.length - 1].y, pts[0].x, pts[0].y], { stroke: '#7C3AED', strokeWidth: 2, selectable: false, evented: false });
        canvas.add(closingLine);
        polylineSegmentsRef.current.push(closingLine);
      }
      const firstSeg = polylineSegmentsRef.current[0];
      if (firstSeg) {
        firstSeg.set({ usisPolylinePoints: pts, x1: pts[0].x, y1: pts[0].y, x2: pts[pts.length - 1].x, y2: pts[pts.length - 1].y });
        createTakeoffFromObject(firstSeg, measurementTool);
      }
      polylineSegmentsRef.current.forEach((s) => { try { canvas.remove(s); } catch (_) {} });
      polylineSegmentsRef.current = [];
      polylinePointsRef.current = [];
      takeoffActiveRef.current = false;
      setTakeoffActive(false);
      canvas.renderAll();
    });
  };

  const loadAnnotations = async (selectedScope: ScopeKey) => {
    if (!drawing) return;
    setLoadingAnnotations(true);
    setError(null);
    try {
      const response = await fetch(`/api/drawings/${drawing.id}/annotations?scope=${selectedScope}`, {
        headers: authHeaders,
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error || 'Failed to load markups');
      }

      const map = new Map<number, any[]>();
      for (const ann of payload.data || []) {
        const page = Number(ann.page || 1);
        const current = map.get(page) || [];
        current.push(ann.data || {});
        map.set(page, current);
      }
      pageMarkupMapRef.current = map;
      loadCurrentPageObjects();
    } catch (err: any) {
      setError(err?.message || 'Failed to load markups');
    } finally {
      setLoadingAnnotations(false);
    }
  };

  const loadCalibrationForPage = async (pageNumber: number) => {
    if (!drawing) return;
    try {
      const response = await fetch(`/api/drawings/${drawing.id}/calibration?page_number=${pageNumber}`, { headers: authHeaders });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || 'Failed to load calibration');
      }
      const data = payload?.data as DrawingScale;
      if (data) {
        setDrawingScales((prev) => ({ ...prev, [pageNumber]: data }));
      }
    } catch (_) {
      // Non-fatal: leave page uncalibrated.
    }
  };

  const loadTakeoffs = async () => {
    if (!drawing) return;
    const response = await fetch(`/api/drawings/${drawing.id}/takeoffs`, { headers: authHeaders });
    const payload = await response.json();
    if (!response.ok || !payload?.success) {
      throw new Error(payload?.message || 'Failed to load takeoffs');
    }
    setTakeoffItems(Array.isArray(payload?.data) ? payload.data : []);
  };

  const loadCostCodes = async () => {
    if (!drawing?.project_id) return;
    try {
      const selectedResp = await fetch(`/api/job-cost-codes/project/${drawing.project_id}/selected`, { headers: authHeaders });
      const selectedPayload = await selectedResp.json();
      let rows = Array.isArray(selectedPayload?.data) ? selectedPayload.data : [];
      if (!rows.length) {
        const applicableResp = await fetch(`/api/job-cost-codes/applicable/${drawing.project_id}`, { headers: authHeaders });
        const applicablePayload = await applicableResp.json();
        rows = Array.isArray(applicablePayload?.data) ? applicablePayload.data : [];
      }
      setCostCodes(rows.map((row: any) => ({ id: Number(row.id), code: String(row.code || ''), title: String(row.title || '') })));
    } catch (_) {
      setCostCodes([]);
    }
  };

  const saveCalibration = async () => {
    if (!drawing) return;
    const realDist = parseFloat(calDraft.realDist);
    if (!realDist || realDist <= 0) throw new Error('Enter a valid real-world distance.');
    const pixelLen = pendingCalibrationPixelsRef.current;
    if (!pixelLen || pixelLen <= 0) throw new Error('No calibration line drawn — draw a line first.');
    const response = await fetch(`/api/drawings/${drawing.id}/calibration`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        page_number: currentPage,
        numerator: 1,
        denominator: realDist,   // unitsPerPixel = denominator / pixel_length = realDist / pixels
        unit: calDraft.unit,
        pixel_length: pixelLen,
      }),
    });
    const payload = await response.json();
    if (!response.ok || !payload?.success) {
      throw new Error(payload?.message || 'Failed to save calibration');
    }
    setDrawingScales((prev) => ({ ...prev, [currentPage]: payload.data }));
    // clean up canvas calibration graphics
    const canvas = fabricCanvasRef.current;
    if (canvas) {
      [calLineRef, calDot1Ref, calDot2Ref].forEach((ref) => {
        if (ref.current) { try { canvas.remove(ref.current); } catch (_) {} ref.current = null; }
      });
      canvas.renderAll();
    }
    setSavingMessage(`Scale set: ${realDist} ${calDraft.unit} = ${pixelLen.toFixed(1)} px · Ready to measure.`);
  };

  const saveTakeoffs = async () => {
    if (!drawing) return;
    const response = await fetch(`/api/drawings/${drawing.id}/takeoffs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ items: takeoffItems, replace: true }),
    });
    const payload = await response.json();
    if (!response.ok || !payload?.success) {
      throw new Error(payload?.message || 'Failed to save takeoffs');
    }
    setTakeoffItems(Array.isArray(payload?.data) ? payload.data : takeoffItems);
  };

  const importToEstimate = async () => {
    if (!drawing) return;
    setImportingTakeoffs(true);
    setError(null);
    try {
      await saveTakeoffs();
      const response = await fetch(`/api/drawings/${drawing.id}/takeoffs/push-to-estimate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ takeoff_item_ids: takeoffItems.filter((item) => item.id).map((item) => item.id) }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || 'Failed to import takeoffs');
      }
      const redirectPath = payload?.data?.redirect_path;
      setSavingMessage(redirectPath ? `Quantities pushed to estimate. Open ${redirectPath}` : 'Quantities pushed to estimate successfully.');
    } catch (err: any) {
      setError(err?.message || 'Failed to import takeoffs');
    } finally {
      setImportingTakeoffs(false);
    }
  };

  const renderPdfPage = async (pageNum: number, scale: number) => {
    if (!pdfDoc || !pdfCanvasRef.current) return;
    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const canvas = pdfCanvasRef.current;
    const context = canvas.getContext('2d');
    if (!context) return;

    canvas.width = viewport.width;
    canvas.height = viewport.height;

    const overlay = overlayCanvasRef.current;
    if (overlay) {
      overlay.width = viewport.width;
      overlay.height = viewport.height;
    }

    const fCanvas = await ensureFabricCanvas();
    fCanvas.setWidth(viewport.width);
    fCanvas.setHeight(viewport.height);

    await page.render({ canvasContext: context, viewport, canvas }).promise;
    loadCurrentPageObjects();
  };

  useEffect(() => {
    if (!open || !drawing) return;

    let canceled = false;
    const cacheVersion = [drawing.uploaded_at || '', drawing.revision || '', drawing.status || '', String(drawing.id || '')].join('|');
    const loadPdf = async () => {
      setLoadingPdf(true);
      setError(null);
      setSavingMessage(null);
      setCurrentPage(1);
      setZoom(0.5);
      setPanOffset({ x: 0, y: 0 });
      setTool('cursor');
      takeoffActiveRef.current = false;
      setTakeoffActive(false);
      polylinePointsRef.current = [];
      polylineSegmentsRef.current = [];
      polylinePreviewRef.current = null;
      pageMarkupMapRef.current = new Map();
      setDrawingScales({});
      setTakeoffItems([]);
      focusAppliedRef.current = false;

      try {
        const cachedBlob = await getCachedDrawing(drawing.project_id, drawing.id, cacheVersion);
        let blob: Blob | null = cachedBlob;

        if (!blob) {
          const response = await fetch(`/api/drawings/${drawing.id}/viewer`, { headers: authHeaders });
          if (!response.ok) {
            throw new Error('Failed to load drawing PDF');
          }
          blob = await response.blob();
          void cacheDrawing(drawing.project_id, drawing.id, blob, cacheVersion);
          if (!canceled) {
            setSavingMessage('Drawing cached locally for faster reloads.');
          }
        } else if (!canceled) {
          setSavingMessage('Drawing loaded from local cache.');
        }

        if (!blob) {
          throw new Error('Failed to load drawing PDF');
        }

        const buffer = await blob.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({ data: buffer });
        const doc = await loadingTask.promise;
        if (canceled) return;
        setPdfDoc(doc);
        setTotalPages(doc.numPages || 1);
        setCurrentPage(Math.max(1, focusTakeoffPage || 1));
      } catch (err: any) {
        if (!canceled) setError(err?.message || 'Failed to load drawing PDF');
      } finally {
        if (!canceled) setLoadingPdf(false);
      }
    };

    void loadPdf();
    void loadTakeoffs().catch((err: any) => !canceled && setError(err?.message || 'Failed to load takeoffs'));
    void loadCostCodes();
    void loadCalibrationForPage(1);

    return () => {
      canceled = true;
      // Dispose Fabric canvas so the DOM element is clean for the next open.
      if (fabricCanvasRef.current) {
        try { fabricCanvasRef.current.dispose(); } catch (_) {}
        fabricCanvasRef.current = null;
      }
    };
  }, [open, drawing?.id, drawing?.project_id, drawing?.uploaded_at, drawing?.revision, drawing?.status, focusTakeoffPage]);

  useEffect(() => {
    if (!open || !drawing || !focusTakeoffPage) return;
    setCurrentPage(Math.max(1, focusTakeoffPage));
  }, [open, drawing?.id, focusTakeoffPage]);

  // Also dispose on component unmount.
  useEffect(() => () => {
    if (fabricCanvasRef.current) {
      try { fabricCanvasRef.current.dispose(); } catch (_) {}
      fabricCanvasRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!open || !drawing || !pdfDoc) return;
    void renderPdfPage(currentPage, zoom);
  }, [pdfDoc, currentPage, zoom, open, drawing?.id, takeoffsForCurrentPage.length]);

  useEffect(() => {
    if (!open || !drawing) return;
    void loadCalibrationForPage(currentPage);
  }, [open, drawing?.id, currentPage]);

  useEffect(() => {
    if (!open || !drawing) return;
    void loadAnnotations(scope);
  }, [open, drawing?.id, scope]);

  useEffect(() => {
    if (!open || !drawing || !fabricCanvasRef.current) return;
    loadCurrentPageObjects();
  }, [takeoffItems, currentPage, open, drawing?.id]);

  useEffect(() => {
    if (!open) return;
    const handler = async (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      const canvas = fabricCanvasRef.current;
      if (!canvas) return;
      const activeObject = canvas.getActiveObject?.();
      if (!activeObject) return;

      const targetId = Number(activeObject?.get?.('takeoffId') || 0);
      if (!targetId) return;
      event.preventDefault();

      const existing = takeoffItemsRef.current.find((item) => Number(item.id || 0) === targetId);
      if (!existing) return;

      pushHistory({
        id: `${Date.now()}-${Math.random()}`,
        action: 'deleted',
        item: { ...existing },
        timestamp: new Date().toISOString(),
      });

      canvas.remove(activeObject);
      canvas.renderAll();
      setTakeoffItems((prev) => prev.filter((item) => Number(item.id || 0) !== targetId));
      if (drawing && targetId > 0) {
        await fetch(`/api/drawings/${drawing.id}/takeoffs/${targetId}`, { method: 'DELETE', headers: authHeaders });
      }
      setSavingMessage('Takeoff removed. Use History > Undo to restore.');
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, drawing?.id, authHeaders]);

  const saveMarkups = async (publish = false) => {
    if (!drawing) return;
    persistCurrentPageObjects();

    const map = pageMarkupMapRef.current;
    const requests: Promise<Response>[] = [];
    setSaving(true);
    setError(null);

    try {
      await saveTakeoffs();

      for (const [page, objects] of map.entries()) {
        if (!objects || objects.length === 0) continue;
        requests.push(
          fetch(`/api/drawings/${drawing.id}/annotations`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
            },
            body: JSON.stringify({ page, objects, is_published: publish }),
          })
        );
      }

      const responses = await Promise.all(requests);
      for (const r of responses) {
        if (!r.ok) {
          const p = await r.json().catch(() => ({}));
          throw new Error(p?.error || 'Failed to save markups');
        }
      }

      if (publish) {
        const publishResp = await fetch(`/api/drawings/${drawing.id}/annotations/publish`, {
          method: 'POST',
          headers: authHeaders,
        });
        if (!publishResp.ok) {
          const p = await publishResp.json().catch(() => ({}));
          throw new Error(p?.error || 'Failed to publish markups');
        }
      }

      setSavingMessage(publish ? 'Markups saved and published.' : 'Markups saved.');
      if (publish) setScope('published');
    } catch (err: any) {
      setError(err?.message || 'Failed to save markups');
    } finally {
      setSaving(false);
    }
  };

  const downloadPdf = () => {
    if (!drawing) return;
    const link = document.createElement('a');
    link.href = `/api/drawings/${drawing.id}/viewer`;
    link.download = `${drawing.sheet_number || 'drawing'}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleViewerWheel = (event: React.WheelEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setZoom((current) => {
      if (event.deltaY < 0) return Math.min(5, Number((current + 0.1).toFixed(2)));
      if (event.deltaY > 0) return Math.max(0.01, Number((current - 0.1).toFixed(2)));
      return current;
    });
  };

  const handleFitToPage = () => {
    const pane = viewerPaneRef.current;
    const canvas = pdfCanvasRef.current;
    if (!pane || !canvas) return;
    const paneW = pane.clientWidth - 32; // 16px padding each side
    const paneH = pane.clientHeight - 32;
    const canvasW = canvas.width / (window.devicePixelRatio || 1);
    const canvasH = canvas.height / (window.devicePixelRatio || 1);
    if (canvasW === 0 || canvasH === 0) return;
    const scaleW = paneW / canvasW;
    const scaleH = paneH / canvasH;
    const fitZoom = Math.min(scaleW, scaleH, 5);
    setZoom(Number(fitZoom.toFixed(2)));
    setPanOffset({ x: 0, y: 0 });
  };

  useEffect(() => {
    const pane = viewerPaneRef.current;
    const pdfCanvas = pdfCanvasRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    if (!pane) return;

    const nativeWheelHandler = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setZoom((current) => {
        if (event.deltaY < 0) return Math.min(5, Number((current + 0.1).toFixed(2)));
        if (event.deltaY > 0) return Math.max(0.01, Number((current - 0.1).toFixed(2)));
        return current;
      });
    };

    const opts: AddEventListenerOptions = { passive: false, capture: true };
    pane.addEventListener('wheel', nativeWheelHandler, opts);
    pdfCanvas?.addEventListener('wheel', nativeWheelHandler, opts);
    overlayCanvas?.addEventListener('wheel', nativeWheelHandler, opts);

    return () => {
      pane.removeEventListener('wheel', nativeWheelHandler, opts);
      pdfCanvas?.removeEventListener('wheel', nativeWheelHandler, opts);
      overlayCanvas?.removeEventListener('wheel', nativeWheelHandler, opts);
    };
  }, [open, drawing?.id, currentPage]);

  return (
    <Dialog open={open} onClose={() => { setTool('cursor'); takeoffActiveRef.current = false; polylinePointsRef.current = []; polylineSegmentsRef.current = []; polylinePreviewRef.current = null; onClose(); }} fullScreen>
      <Box sx={{ bgcolor: '#0066CC', color: '#E5E7EB', px: 2, py: 1.2, borderBottom: '1px solid #0052A3' }}>
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <IconButton size="small" sx={{ color: '#E5E7EB' }} onClick={onClose}>
            <CloseIcon />
          </IconButton>
          <FormControl size="small" sx={{ minWidth: 120, ml: 1 }}>
            <InputLabel sx={{ color: '#9CA3AF' }}>Revision</InputLabel>
            <Select
              value={drawing?.revision || '0'}
              label="Revision"
              sx={{ color: '#E5E7EB', '& .MuiOutlinedInput-notchedOutline': { borderColor: '#334155' } }}
            >
              <MenuItem value={drawing?.revision || '0'}>{drawing?.revision || '0'}</MenuItem>
            </Select>
          </FormControl>

          <Chip
            size="small"
            icon={currentScale.calibrated ? <RuleIcon /> : <InfoIcon />}
            label={parseScaleLabel(currentScale)}
            color={currentScale.calibrated ? 'success' : 'warning'}
            variant={currentScale.calibrated ? 'filled' : 'outlined'}
          />

          <Stack direction="row" spacing={0.5} sx={{ ml: 'auto' }}>
            {/* Review with Local AI – captures current canvas and opens ChatBot */}
            <Tooltip
              title={
                localAiStatus === 'unreachable'
                  ? 'Local AI server is not reachable – ensure llama.cpp is running on port 8000'
                  : 'Analyze with Llama 4 Scout – California Code Review'
              }
            >
              <span>
                <Button
                  size="small"
                  variant="contained"
                  color="secondary"
                  startIcon={<AIReviewIcon fontSize="small" />}
                  onClick={() => void handleReviewWithAI()}
                  disabled={aiReviewLoading || !drawing || localAiStatus === 'unreachable'}
                  sx={{
                    bgcolor: '#7C3AED',
                    '&:hover': { bgcolor: '#6D28D9' },
                    whiteSpace: 'nowrap',
                    fontSize: 12,
                    px: 1.2,
                    py: 0.5,
                    mr: 0.5,
                  }}
                >
                  {aiReviewLoading ? 'Capturing…' : 'Review with Local AI'}
                </Button>
              </span>
            </Tooltip>
            <Tooltip title="Download"><IconButton size="small" sx={{ color: '#E5E7EB' }} onClick={downloadPdf}><DownloadIcon fontSize="small" /></IconButton></Tooltip>
            <Tooltip title="Markup"><IconButton size="small" sx={{ color: '#E5E7EB' }}><EditIcon fontSize="small" /></IconButton></Tooltip>
            <Tooltip title="Filter"><IconButton size="small" sx={{ color: '#E5E7EB' }}><FilterIcon fontSize="small" /></IconButton></Tooltip>
            <Tooltip title="Info"><IconButton size="small" sx={{ color: '#E5E7EB' }}><InfoIcon fontSize="small" /></IconButton></Tooltip>
            <Tooltip title="Search"><IconButton size="small" sx={{ color: '#E5E7EB' }}><SearchIcon fontSize="small" /></IconButton></Tooltip>
            <Tooltip title="Activity"><IconButton size="small" sx={{ color: '#E5E7EB' }}><ActivityIcon fontSize="small" /></IconButton></Tooltip>
          </Stack>
        </Stack>
      </Box>

      {loadingPdf || loadingAnnotations || saving ? <LinearProgress /> : null}
      {error ? <Alert severity="error">{error}</Alert> : null}
      {savingMessage ? <Alert severity="success" onClose={() => setSavingMessage(null)}>{savingMessage}</Alert> : null}

      <Box sx={{ display: 'grid', gridTemplateColumns: showMarkupPanel ? '72px 1fr 300px' : '72px 1fr', height: 'calc(100vh - 130px)' }}>
        <Box sx={{ borderRight: '1px solid #E5E7EB', bgcolor: '#F8FAFC', p: 1 }}>
          <Stack spacing={0.75}>

            {/* ── Start / Stop Takeoff ── */}
            <Tooltip title={tool === 'measure' ? 'Stop takeoff (Esc)' : `Start ${measurementTool} takeoff`} placement="right">
              <Button
                size="small"
                variant={tool === 'measure' ? 'contained' : 'outlined'}
                color={tool === 'measure' ? 'error' : 'primary'}
                fullWidth
                startIcon={<MeasureIcon fontSize="small" />}
                onClick={() => void applyTool(tool === 'measure' ? 'cursor' : 'measure')}
                sx={{ textTransform: 'none', fontWeight: 700, fontSize: 11, py: 0.75 }}
              >
                {tool === 'measure' ? 'Stop' : 'Start'} Takeoff
              </Button>
            </Tooltip>
            {tool === 'measure' && (
              <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 10, textAlign: 'center', lineHeight: 1.3 }}>
                Click to add points<br />Right-click to finish<br />Esc to cancel
              </Typography>
            )}

            <ToggleButtonGroup
              orientation="vertical"
              value={tool}
              exclusive
              onChange={(_, v) => v && void applyTool(v)}
              size="small"
            >
              <ToggleButton value="cursor"><CursorIcon fontSize="small" /></ToggleButton>
              <ToggleButton value="pen"><PenIcon fontSize="small" /></ToggleButton>
              <ToggleButton value="line"><LineIcon fontSize="small" /></ToggleButton>
              <ToggleButton value="rectangle"><RectangleIcon fontSize="small" /></ToggleButton>
              <ToggleButton value="circle"><CircleIcon fontSize="small" /></ToggleButton>
              <ToggleButton value="cloud"><CloudIcon fontSize="small" /></ToggleButton>
              <ToggleButton value="arrow"><ArrowIcon fontSize="small" /></ToggleButton>
              <ToggleButton value="measure"><MeasureIcon fontSize="small" /></ToggleButton>
              <ToggleButton value="calibrate"><CalibrateIcon fontSize="small" /></ToggleButton>
              <ToggleButton value="text"><TextIcon fontSize="small" /></ToggleButton>
              <ToggleButton value="stamp"><StampIcon fontSize="small" /></ToggleButton>
            </ToggleButtonGroup>

            <Tooltip title="Auto Detect Scale: Draw a known line first, then enter its real-world length.">
              <Button
                size="small"
                variant="outlined"
                startIcon={<AutoDetectScaleIcon fontSize="small" />}
                onClick={() => {
                  setDetectedScaleResult(null);
                  refreshScaleLineCandidates();
                  setScaleDetectDialogOpen(true);
                }}
              >
                Auto Detect Scale
              </Button>
            </Tooltip>

            <FormControl size="small">
              <InputLabel id="measurement-mode-label">Measure</InputLabel>
              <Select
                labelId="measurement-mode-label"
                value={measurementTool}
                label="Measure"
                onChange={(e) => setMeasurementTool(e.target.value as MeasurementTool)}
              >
                <MenuItem value="linear">Linear</MenuItem>
                <MenuItem value="area">Area</MenuItem>
                <MenuItem value="volume">Volume</MenuItem>
                <MenuItem value="count">Count</MenuItem>
              </Select>
            </FormControl>

            <FormControl size="small">
              <InputLabel id="cost-code-quick-assign">Cost Code</InputLabel>
              <Select
                labelId="cost-code-quick-assign"
                value={selectedCostCode}
                label="Cost Code"
                onChange={(e) => setSelectedCostCode(e.target.value as number | '')}
              >
                <MenuItem value="">None</MenuItem>
                {costCodes.map((code) => (
                  <MenuItem key={code.id} value={code.id}>{code.code} · {code.title}</MenuItem>
                ))}
              </Select>
            </FormControl>

            <Divider />

            <Button size="small" variant="outlined" startIcon={<SaveIcon />} onClick={() => void saveMarkups(false)}>
              Save
            </Button>
            <Button size="small" variant="contained" startIcon={<PublishIcon />} onClick={() => void saveMarkups(true)}>
              Save & Publish
            </Button>
          </Stack>
        </Box>

        {/* ── Zoom / Pan toolbar ── */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 1.5, py: 0.75, bgcolor: '#1F2937', borderBottom: '1px solid #374151', flexShrink: 0, flexWrap: 'nowrap', overflowX: 'auto' }}>

          {/* SET SCALE — most prominent control */}
          <Tooltip title={currentScale.calibrated ? 'Scale calibrated — click to recalibrate' : 'Set drawing scale: enter a known distance then click 2 points'}>
            <Button
              size="small"
              variant="contained"
              startIcon={<CalibrateIcon fontSize="small" />}
              onClick={() => {
                setCalDraft({ realDist: '', unit: 'ft' });
                setCalibrationModalOpen(true);
              }}
              sx={{
                fontSize: 12, fontWeight: 700, textTransform: 'none',
                px: 1.5, py: 0.5, mr: 0.5,
                bgcolor: currentScale.calibrated ? '#059669' : '#F59E0B',
                color: '#fff',
                flexShrink: 0,
                '&:hover': { bgcolor: currentScale.calibrated ? '#047857' : '#D97706' },
              }}
            >
              {currentScale.calibrated ? `✓ Scale: ${currentScale.denominator} ${currentScale.unit}` : '⚠ Set Scale'}
            </Button>
          </Tooltip>
          <Divider orientation="vertical" flexItem sx={{ borderColor: '#374151', mx: 0.5 }} />

          <Tooltip title="Fit to Page">
            <IconButton size="small" sx={{ color: '#D1D5DB' }} onClick={handleFitToPage}>
              <FitScreenIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Reset View (100%)">
            <IconButton size="small" sx={{ color: '#D1D5DB' }} onClick={() => { setZoom(1); setPanOffset({ x: 0, y: 0 }); }}>
              <ResetViewIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Divider orientation="vertical" flexItem sx={{ borderColor: '#374151', mx: 0.5 }} />
          <Tooltip title="Zoom Out">
            <IconButton size="small" sx={{ color: '#D1D5DB' }} onClick={() => setZoom((z) => Math.max(0.01, Number((z - 0.25).toFixed(2))))}>
              <ZoomOutIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Box
            component="input"
            type="number"
            value={Math.round(zoom * 100)}
            onChange={(e) => {
              const v = Number((e as React.ChangeEvent<HTMLInputElement>).target.value) / 100;
              if (v >= 0.01 && v <= 5) setZoom(Number(v.toFixed(2)));
            }}
            sx={{ width: 52, textAlign: 'center', bgcolor: '#111827', color: '#F9FAFB', border: '1px solid #374151', borderRadius: 1, fontSize: 13, px: 0.5, py: 0.3, '&::-webkit-inner-spin-button': { display: 'none' } }}
          />
          <Typography sx={{ color: '#9CA3AF', fontSize: 13, lineHeight: 1 }}>%</Typography>
          <Tooltip title="Zoom In">
            <IconButton size="small" sx={{ color: '#D1D5DB' }} onClick={() => setZoom((z) => Math.min(5, Number((z + 0.25).toFixed(2))))}>
              <ZoomInIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Divider orientation="vertical" flexItem sx={{ borderColor: '#374151', mx: 0.5 }} />
          {[0.5, 0.75, 1, 1.5, 2].map((level) => (
            <Tooltip key={level} title={`${level * 100}%`}>
              <Box
                onClick={() => { setZoom(level); setPanOffset({ x: 0, y: 0 }); }}
                sx={{ px: 1, py: 0.3, borderRadius: 1, fontSize: 12, cursor: 'pointer', bgcolor: zoom === level ? '#3B82F6' : 'transparent', color: zoom === level ? '#fff' : '#9CA3AF', '&:hover': { bgcolor: '#374151', color: '#fff' } }}
              >
                {level * 100}%
              </Box>
            </Tooltip>
          ))}
          <Divider orientation="vertical" flexItem sx={{ borderColor: '#374151', mx: 0.5 }} />
          <Tooltip title={panMode ? 'Pan Mode ON — click to disable' : 'Pan Mode (drag to pan)'}>
            <IconButton
              size="small"
              onClick={() => setPanMode((p) => !p)}
              sx={{ color: panMode ? '#3B82F6' : '#D1D5DB', bgcolor: panMode ? 'rgba(59,130,246,0.15)' : 'transparent', borderRadius: 1 }}
            >
              <PanToolIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 1 }}>
            {takeoffActive && (
              <Tooltip title="Takeoff in progress — click to stop">
                <Button
                  size="small"
                  variant="contained"
                  color="error"
                  startIcon={<MeasureIcon fontSize="small" />}
                  onClick={() => void applyTool('cursor')}
                  sx={{
                    fontWeight: 700,
                    fontSize: 11,
                    textTransform: 'none',
                    animation: 'pulse 1.4s ease-in-out infinite',
                    '@keyframes pulse': {
                      '0%, 100%': { boxShadow: '0 0 0 0 rgba(239,68,68,0.55)' },
                      '50%': { boxShadow: '0 0 0 6px rgba(239,68,68,0)' },
                    },
                  }}
                >
                  ● Takeoff Active — Stop
                </Button>
              </Tooltip>
            )}
            <Box sx={{ color: '#6B7280', fontSize: 12 }}>
              Scroll to zoom · Middle-drag or Pan mode to pan
            </Box>
          </Box>
        </Box>

        <Box ref={viewerPaneRef} sx={{ bgcolor: '#111827', overflow: 'hidden', p: 2, cursor: tool === 'calibrate' ? 'crosshair' : panMode ? (midPanActiveRef.current ? 'grabbing' : 'grab') : tool === 'measure' ? 'crosshair' : 'default', flex: 1, minHeight: 0, position: 'relative' }} onWheel={handleViewerWheel} onWheelCapture={handleViewerWheel}>

          {/* ── Calibration instruction banner ── */}
          {tool === 'calibrate' && (
            <Box sx={{
              position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)',
              zIndex: 20, bgcolor: '#1E40AF', color: '#fff', px: 3, py: 1.2,
              borderRadius: 2, boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
              display: 'flex', alignItems: 'center', gap: 1.5, pointerEvents: 'none',
            }}>
              <Box sx={{ fontSize: 22 }}>{calStep === 1 ? '📍' : '✅'}</Box>
              <Box>
                <Typography sx={{ fontWeight: 700, fontSize: 14, lineHeight: 1.3 }}>
                  {calStep === 1
                    ? `Click point 1 on the drawing  ·  Known distance: ${calDraft.realDist} ${calDraft.unit}`
                    : 'Saving scale…'}
                </Typography>
                <Typography sx={{ fontSize: 11, opacity: 0.85 }}>
                  {calStep === 1 ? 'Then click the other end of that same dimension' : ''}
                </Typography>
              </Box>
              <Button
                size="small"
                variant="outlined"
                sx={{ color: '#fff', borderColor: 'rgba(255,255,255,0.5)', fontSize: 11, pointerEvents: 'all', ml: 1 }}
                onClick={() => void applyTool('cursor')}
              >
                Cancel
              </Button>
            </Box>
          )}

          <Box
            data-pan-inner="1"
            sx={{
              width: 'fit-content',
              mx: 'auto',
              position: 'relative',
              transform: `translate(${panOffset.x}px, ${panOffset.y}px)`,
              transition: midPanActiveRef.current ? 'none' : 'transform 0.05s linear',
            }}
          >
            <canvas ref={pdfCanvasRef} onWheel={handleViewerWheel} onWheelCapture={handleViewerWheel} style={{ display: 'block', background: '#fff', borderRadius: 8 }} />
            <canvas ref={overlayCanvasRef} onWheel={handleViewerWheel} onWheelCapture={handleViewerWheel} style={{ position: 'absolute', left: 0, top: 0 }} />
            {canvasTooltip.open ? (
              <Box
                sx={{
                  position: 'absolute',
                  left: canvasTooltip.x + 16,
                  top: canvasTooltip.y + 8,
                  px: 1,
                  py: 0.4,
                  borderRadius: 1,
                  backgroundColor: 'rgba(15,23,42,0.92)',
                  color: '#F8FAFC',
                  fontSize: 11,
                  pointerEvents: 'none',
                  maxWidth: 280,
                  zIndex: 5,
                }}
              >
                {canvasTooltip.text}
              </Box>
            ) : null}
          </Box>
        </Box>

        {showMarkupPanel ? (
          <Box sx={{ borderLeft: '1px solid #E5E7EB', bgcolor: '#FFFFFF', p: 1.5, overflow: 'auto' }}>
            <Stack spacing={1.5}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography sx={{ fontWeight: 700 }}>Takeoff & Markups</Typography>
                <Button size="small" startIcon={<CollapsePanelIcon />} onClick={() => setShowMarkupPanel(false)}>Collapse</Button>
              </Stack>

              <Box sx={{ border: '1px solid #E2E8F0', borderRadius: 1.5, p: 1.2, bgcolor: '#F8FAFC' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                  <Typography sx={{ fontWeight: 700, fontSize: 13 }}>Takeoff Summary</Typography>
                  <Stack direction="row" spacing={0.8}>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<ExportExcelIcon />}
                      onClick={() => void exportTakeoffsToExcel()}
                      disabled={exportingTakeoffs || takeoffItems.length === 0}
                    >
                      {exportingTakeoffs ? 'Exporting…' : 'Export Excel'}
                    </Button>
                    <Button size="small" variant="contained" onClick={() => void importToEstimate()} disabled={importingTakeoffs || takeoffItems.length === 0}>
                      {importingTakeoffs ? 'Pushing…' : 'Push Quantities'}
                    </Button>
                  </Stack>
                </Stack>

                <Tabs
                  value={takeoffPanelTab}
                  onChange={(_, value) => setTakeoffPanelTab(value)}
                  sx={{ minHeight: 34, mb: 1.2 }}
                >
                  <Tab value="summary" label="Summary" sx={{ minHeight: 34, fontSize: 12 }} />
                  <Tab value="history" label="History" sx={{ minHeight: 34, fontSize: 12 }} />
                </Tabs>

                {takeoffPanelTab === 'summary' ? (
                  <Stack spacing={1}>
                    {groupedTakeoffs.length === 0 ? (
                      <Typography variant="caption" color="text.secondary">No takeoff items yet.</Typography>
                    ) : groupedTakeoffs.map(([key, group]) => (
                      <Box key={key} sx={{ border: '1px solid #E5E7EB', borderRadius: 1, p: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>{group.label}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          Subtotal: {group.total.toFixed(2)} {group.unit || ''} · {group.items.length} item(s)
                        </Typography>
                      </Box>
                    ))}
                    {groupedTakeoffs.length > 0 ? (
                      <Box sx={{ border: '1px solid #CBD5E1', borderRadius: 1, p: 1, bgcolor: '#EEF2FF' }}>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          Grand Total: {grandTakeoffTotal.toFixed(2)} units
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Combined total across all grouped takeoff quantities.
                        </Typography>
                      </Box>
                    ) : null}
                  </Stack>
                ) : (
                  <Stack spacing={1}>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<UndoIcon />}
                      onClick={() => void undoLastMeasurementAction()}
                      disabled={measurementHistory.length === 0}
                    >
                      Undo Last Action
                    </Button>
                    {measurementHistory.length === 0 ? (
                      <Typography variant="caption" color="text.secondary">No recent measurement actions.</Typography>
                    ) : measurementHistory.map((entry) => (
                      <Box key={entry.id} sx={{ border: '1px solid #E5E7EB', borderRadius: 1, p: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>{entry.item.description || `${entry.item.type} takeoff`}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {entry.action.toUpperCase()} · {entry.item.quantity.toFixed(2)} {entry.item.unit || ''} · {new Date(entry.timestamp).toLocaleTimeString()}
                        </Typography>
                      </Box>
                    ))}
                  </Stack>
                )}
              </Box>

              <Box sx={{ border: '1px solid #E2E8F0', borderRadius: 1.5, p: 1.2 }}>
                <Typography sx={{ fontWeight: 700, fontSize: 13, mb: 1 }}>Current Page Takeoffs</Typography>
                <Stack spacing={1}>
                  {takeoffsForCurrentPage.length === 0 ? (
                    <Typography variant="caption" color="text.secondary">No takeoffs on page {currentPage}.</Typography>
                  ) : takeoffsForCurrentPage.map((item) => (
                    <Box key={String(item.id)} sx={{ border: '1px solid #E5E7EB', borderRadius: 1, p: 1 }}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <input
                          type="color"
                          value={item.color || costCodeColorMap[Number(item.job_cost_code_id || 0)] || '#3b82f6'}
                          onChange={(e) => {
                            const nextColor = e.target.value;
                            applyTakeoffItemUpdate(item.id, (current) => ({ ...current, color: nextColor }));
                            updateCanvasTakeoffMetadata(item.id, { stroke: nextColor, color: nextColor });
                          }}
                          style={{ width: 26, height: 26, border: 'none', background: 'transparent', padding: 0 }}
                        />
                        <Box sx={{ flex: 1 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {item.description || `${item.type} takeoff`}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {item.quantity.toFixed(2)} {item.unit || ''} {item.job_cost_code?.code ? `· ${item.job_cost_code.code}` : '· Unassigned'}
                          </Typography>
                        </Box>
                        <IconButton
                          size="small"
                          onClick={async () => {
                            const canvas = fabricCanvasRef.current;
                            pushHistory({
                              id: `${Date.now()}-${Math.random()}`,
                              action: 'deleted',
                              item: { ...item },
                              timestamp: new Date().toISOString(),
                            });
                            if (canvas) {
                              const target = canvas.getObjects().find((obj: any) => Number(obj?.get?.('takeoffId')) === Number(item.id));
                              if (target) {
                                canvas.remove(target);
                                canvas.renderAll();
                              }
                            }
                            setTakeoffItems((prev) => prev.filter((x) => Number(x.id) !== Number(item.id)));
                            if (item.id && Number(item.id) > 0) {
                              await fetch(`/api/drawings/${drawing?.id}/takeoffs/${item.id}`, { method: 'DELETE', headers: authHeaders });
                            }
                          }}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Stack>

                      <Stack spacing={1} sx={{ mt: 1 }}>
                        <TextField
                          size="small"
                          label="Quantity"
                          type="number"
                          value={item.quantity}
                          onChange={(e) => {
                            const nextQty = Number(e.target.value) || 0;
                            applyTakeoffItemUpdate(item.id, (current) => ({
                              ...current,
                              quantity: nextQty,
                              formula: {
                                ...(current.formula || {}),
                                calculated_quantity: nextQty,
                              },
                            }));
                          }}
                        />

                        <TextField
                          size="small"
                          label="Line item description"
                          value={item.description || ''}
                          onChange={(e) => {
                            const nextValue = e.target.value;
                            applyTakeoffItemUpdate(item.id, (current) => ({ ...current, description: nextValue }));
                          }}
                        />

                        <FormControl size="small" fullWidth>
                          <InputLabel id={`takeoff-cost-code-${item.id}`}>Cost Code</InputLabel>
                          <Select
                            labelId={`takeoff-cost-code-${item.id}`}
                            value={item.job_cost_code_id || ''}
                            label="Cost Code"
                            onChange={(e) => {
                              const nextCostCodeId = e.target.value ? Number(e.target.value) : null;
                              const matchedCode = costCodes.find((code) => code.id === nextCostCodeId) || null;
                              const nextColor = nextCostCodeId ? (costCodeColorMap[nextCostCodeId] || item.color || '#3b82f6') : (item.color || '#3b82f6');
                              applyTakeoffItemUpdate(item.id, (current) => {
                                const next = {
                                  ...current,
                                  job_cost_code_id: nextCostCodeId,
                                  color: nextColor,
                                  job_cost_code: matchedCode ? { id: matchedCode.id, code: matchedCode.code, title: matchedCode.title } : null,
                                };
                                return isGenericTakeoffDescription(current.description, current.type)
                                  ? { ...next, description: buildTakeoffDescription(next, next.quantity, next.unit || '') }
                                  : next;
                              });
                              updateCanvasTakeoffMetadata(item.id, { job_cost_code_id: nextCostCodeId, stroke: nextColor, color: nextColor });
                            }}
                          >
                            <MenuItem value="">None</MenuItem>
                            {costCodes.map((code) => (
                              <MenuItem key={code.id} value={code.id}>{code.code} · {code.title}</MenuItem>
                            ))}
                          </Select>
                        </FormControl>

                        <Stack direction="row" spacing={1}>
                          <TextField
                            size="small"
                            label="Multiplier"
                            type="number"
                            fullWidth
                            value={item.formula?.multiplier ?? 1}
                            onChange={(e) => {
                              const nextMultiplier = Number(e.target.value) || 1;
                              applyTakeoffItemUpdate(item.id, (current) => {
                                const metrics = calculateTakeoffMetrics(current.type, current.geometry || {}, current.page_number || currentPage, {
                                  ...(current.formula || {}),
                                  multiplier: nextMultiplier,
                                });
                                const next = {
                                  ...current,
                                  quantity: metrics.quantity,
                                  unit: metrics.unit,
                                  formula: metrics.formula,
                                  geometry: { ...(current.geometry || {}), formula: metrics.formula },
                                };
                                return isGenericTakeoffDescription(current.description, current.type)
                                  ? { ...next, description: buildTakeoffDescription(next, metrics.quantity, metrics.unit) }
                                  : next;
                              });
                              updateCanvasTakeoffMetadata(item.id, { formula: { ...(item.formula || {}), multiplier: nextMultiplier } });
                            }}
                          />
                          {(item.type === 'area' || item.type === 'volume') ? (
                            <TextField
                              size="small"
                              label="Waste %"
                              type="number"
                              fullWidth
                              value={item.formula?.waste_percent ?? 0}
                              onChange={(e) => {
                                const nextWaste = Number(e.target.value) || 0;
                                applyTakeoffItemUpdate(item.id, (current) => {
                                  const metrics = calculateTakeoffMetrics(current.type, current.geometry || {}, current.page_number || currentPage, {
                                    ...(current.formula || {}),
                                    waste_percent: nextWaste,
                                  });
                                  const next = {
                                    ...current,
                                    quantity: metrics.quantity,
                                    unit: metrics.unit,
                                    formula: metrics.formula,
                                    geometry: { ...(current.geometry || {}), formula: metrics.formula },
                                  };
                                  return isGenericTakeoffDescription(current.description, current.type)
                                    ? { ...next, description: buildTakeoffDescription(next, metrics.quantity, metrics.unit) }
                                    : next;
                                });
                                updateCanvasTakeoffMetadata(item.id, { formula: { ...(item.formula || {}), waste_percent: nextWaste } });
                              }}
                            />
                          ) : null}
                        </Stack>

                        {item.type === 'volume' ? (
                          <Stack direction="row" spacing={1}>
                            <TextField
                              size="small"
                              label="Depth"
                              type="number"
                              fullWidth
                              value={item.formula?.depth ?? 1}
                              onChange={(e) => {
                                const nextDepth = Number(e.target.value) || 1;
                                applyTakeoffItemUpdate(item.id, (current) => {
                                  const metrics = calculateTakeoffMetrics(current.type, current.geometry || {}, current.page_number || currentPage, {
                                    ...(current.formula || {}),
                                    depth: nextDepth,
                                  });
                                  const next = {
                                    ...current,
                                    quantity: metrics.quantity,
                                    unit: metrics.unit,
                                    formula: metrics.formula,
                                    geometry: { ...(current.geometry || {}), formula: metrics.formula },
                                  };
                                  return isGenericTakeoffDescription(current.description, current.type)
                                    ? { ...next, description: buildTakeoffDescription(next, metrics.quantity, metrics.unit) }
                                    : next;
                                });
                                updateCanvasTakeoffMetadata(item.id, { formula: { ...(item.formula || {}), depth: nextDepth } });
                              }}
                            />
                            <TextField
                              size="small"
                              label="Depth Unit"
                              fullWidth
                              value={item.formula?.depth_unit || currentScale.unit || 'ft'}
                              onChange={(e) => {
                                const nextDepthUnit = e.target.value || currentScale.unit || 'ft';
                                applyTakeoffItemUpdate(item.id, (current) => {
                                  const metrics = calculateTakeoffMetrics(current.type, current.geometry || {}, current.page_number || currentPage, {
                                    ...(current.formula || {}),
                                    depth_unit: nextDepthUnit,
                                  });
                                  const next = {
                                    ...current,
                                    quantity: metrics.quantity,
                                    unit: metrics.unit,
                                    formula: metrics.formula,
                                    geometry: { ...(current.geometry || {}), formula: metrics.formula },
                                  };
                                  return isGenericTakeoffDescription(current.description, current.type)
                                    ? { ...next, description: buildTakeoffDescription(next, metrics.quantity, metrics.unit) }
                                    : next;
                                });
                                updateCanvasTakeoffMetadata(item.id, { formula: { ...(item.formula || {}), depth_unit: nextDepthUnit } });
                              }}
                            />
                          </Stack>
                        ) : null}

                        <Typography variant="caption" color="text.secondary">
                          Base: {(item.formula?.base_quantity ?? item.quantity).toFixed(2)} {item.type === 'volume' ? areaUnitLabel(currentScale.unit) : item.unit || ''}
                          {item.type === 'volume' ? ` · Depth ${(item.formula?.depth ?? 1).toFixed(2)} ${item.formula?.depth_unit || currentScale.unit}` : ''}
                        </Typography>
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              </Box>

              <ToggleButtonGroup size="small" exclusive value={scope} onChange={(_, v) => v && setScope(v)}>
                <ToggleButton value="my">My Markups</ToggleButton>
                <ToggleButton value="published">Published</ToggleButton>
              </ToggleButtonGroup>

              <Typography variant="caption" color="text.secondary">
                Page {currentPage} markups: {markupsForCurrentPage.length}
              </Typography>

              <Stack spacing={1}>
                {markupsForCurrentPage.map((obj: any, i: number) => (
                  <Box key={`${obj?.type || 'obj'}-${i}`} sx={{ border: '1px solid #E5E7EB', borderRadius: 1, p: 1 }}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Chip size="small" label={String(obj?.type || 'unknown')} />
                      <Typography variant="caption" color="text.secondary">Page {currentPage}</Typography>
                    </Stack>
                  </Box>
                ))}
              </Stack>
            </Stack>
          </Box>
        ) : null}
      </Box>

      <Box sx={{ borderTop: '1px solid #E5E7EB', px: 2, py: 1, bgcolor: '#F8FAFC' }}>
        <Stack direction="row" alignItems="center" spacing={1.2}>
          <IconButton size="small" disabled={currentPage <= 1} onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}>
            <ArrowBackIcon fontSize="small" />
          </IconButton>
          <Typography variant="body2">Page {currentPage} of {totalPages}</Typography>
          <IconButton size="small" disabled={currentPage >= totalPages} onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}>
            <ArrowForwardIcon fontSize="small" />
          </IconButton>

          <Divider flexItem orientation="vertical" />
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>{Math.round(zoom * 100)}%</Typography>

          <Button size="small" onClick={() => setShowMarkupPanel((s) => !s)} sx={{ ml: 'auto' }}>
            {showMarkupPanel ? 'Hide Markups' : 'Show Markups'}
          </Button>
          {!showMarkupPanel ? (
            <Button size="small" startIcon={<ExpandPanelIcon />} onClick={() => setShowMarkupPanel(true)}>
              Expand Takeoff Panel
            </Button>
          ) : null}
        </Stack>
      </Box>

      <Dialog open={scaleDetectDialogOpen} onClose={() => setScaleDetectDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="h6">Auto Detect Drawing Scale</Typography>
            <Typography variant="body2" color="text.secondary">
              Draw a known dimension with the line tool, then enter the real-world distance for that line.
            </Typography>
            <Stack direction="row" spacing={1.5}>
              <TextField
                label="Known Length"
                type="number"
                fullWidth
                value={scaleDetectDraft.length}
                onChange={(e) => setScaleDetectDraft((prev) => ({ ...prev, length: e.target.value }))}
              />
              <TextField
                label="Unit"
                fullWidth
                value={scaleDetectDraft.unit}
                onChange={(e) => setScaleDetectDraft((prev) => ({ ...prev, unit: e.target.value || 'ft' }))}
                helperText="ft, in, m, mm"
              />
            </Stack>

            <Stack direction="row" spacing={1.2} alignItems="center">
              <FormControl size="small" fullWidth>
                <InputLabel id="scale-line-candidate-label">Calibration Line</InputLabel>
                <Select
                  labelId="scale-line-candidate-label"
                  value={String(selectedScaleLineIndex)}
                  label="Calibration Line"
                  onChange={(e) => setSelectedScaleLineIndex(Number(e.target.value))}
                >
                  {scaleLineCandidates.map((candidate, index) => (
                    <MenuItem key={`${candidate.label}-${index}`} value={String(index)}>
                      {candidate.label}
                    </MenuItem>
                  ))}
                  {scaleLineCandidates.length === 0 ? <MenuItem value="0">No line detected</MenuItem> : null}
                </Select>
              </FormControl>
              <Button size="small" variant="text" onClick={refreshScaleLineCandidates}>Refresh</Button>
            </Stack>

            {detectedScaleResult ? (
              <Alert severity="success">
                Suggested: {detectedScaleResult.scale_label || `${detectedScaleResult.numerator}" = ${detectedScaleResult.denominator} ${detectedScaleResult.unit}`} ·
                {' '}{Math.round(Number(detectedScaleResult.confidence_score || 0) * 100)}% confidence
                {typeof detectedScaleResult.consistency_score === 'number'
                  ? ` · Consistency ${Math.round(Number(detectedScaleResult.consistency_score) * 100)}%`
                  : ''}
              </Alert>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setScaleDetectDialogOpen(false)}>Cancel</Button>
          <Button
            variant="outlined"
            onClick={async () => {
              try {
                await runAutoDetectScale(false);
              } catch (err: any) {
                setError(err?.message || 'Failed to detect scale');
              }
            }}
          >
            Suggest Scale
          </Button>
          <Button
            variant="contained"
            onClick={async () => {
              try {
                await runAutoDetectScale(true);
              } catch (err: any) {
                setError(err?.message || 'Failed to detect scale');
              }
            }}
          >
            Detect & Apply
          </Button>
          {detectedScaleResult ? (
            <Button
              onClick={() => {
                setCalDraft({
                  realDist: String(detectedScaleResult.denominator || ''),
                  unit: String(detectedScaleResult.unit || 'ft'),
                });
                setScaleDetectDialogOpen(false);
                setCalibrationModalOpen(true);
              }}
            >
              Manual Override
            </Button>
          ) : null}
        </DialogActions>
      </Dialog>

      <Dialog
        open={calibrationModalOpen}
        onClose={() => {
          // Cancel before any clicking — clean up if anything was started
          const canvas = fabricCanvasRef.current;
          if (canvas) {
            [calLineRef, calDot1Ref, calDot2Ref].forEach((ref) => {
              if (ref.current) { try { canvas.remove(ref.current); } catch (_) {} ref.current = null; }
            });
            canvas.renderAll();
          }
          pendingCalibrationPixelsRef.current = 0;
          setCalStep(0);
          setCalibrationModalOpen(false);
          void applyTool('cursor');
        }}
        maxWidth="sm"
        fullWidth
      >
        <DialogContent>
          <Stack spacing={2.5} sx={{ pt: 1 }}>
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>
                Set Drawing Scale
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Enter the real-world distance of a known dimension on this drawing — a wall length, room width, door, or the drawing's own scale bar. Then click <strong>Start Measuring</strong> and click two endpoints of that dimension on the drawing.
              </Typography>
            </Box>

            <Stack spacing={1.5}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>Known real-world distance:</Typography>
              <Stack direction="row" spacing={1.5} alignItems="flex-start">
                <TextField
                  label="Distance"
                  type="number"
                  fullWidth
                  autoFocus
                  value={calDraft.realDist}
                  onChange={(e) => setCalDraft((prev) => ({ ...prev, realDist: e.target.value }))}
                  placeholder="e.g. 20"
                  inputProps={{ min: 0.001, step: 'any' }}
                  helperText="The actual size in the real world"
                />
                <TextField
                  select
                  label="Unit"
                  value={calDraft.unit}
                  onChange={(e) => setCalDraft((prev) => ({ ...prev, unit: e.target.value }))}
                  sx={{ minWidth: 100 }}
                >
                  {['ft', 'in', 'm', 'cm', 'mm', 'yd'].map((u) => (
                    <MenuItem key={u} value={u}>{u}</MenuItem>
                  ))}
                </TextField>
              </Stack>
            </Stack>

            <Box sx={{ bgcolor: '#EFF6FF', borderRadius: 1.5, px: 2, py: 1.5, border: '1px solid #BFDBFE' }}>
              <Typography variant="body2" sx={{ fontWeight: 600, color: '#1D4ED8', mb: 0.5 }}>
                📐 How it works
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>
                1. Enter the distance above and click <strong>Start Measuring</strong><br />
                2. Click the <strong>first point</strong> on the drawing<br />
                3. Click the <strong>second point</strong> — scale is set automatically
              </Typography>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => {
              const canvas = fabricCanvasRef.current;
              if (canvas) {
                [calLineRef, calDot1Ref, calDot2Ref].forEach((ref) => {
                  if (ref.current) { try { canvas.remove(ref.current); } catch (_) {} ref.current = null; }
                });
                canvas.renderAll();
              }
              pendingCalibrationPixelsRef.current = 0;
              setCalStep(0);
              setCalibrationModalOpen(false);
              void applyTool('cursor');
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={!calDraft.realDist || parseFloat(calDraft.realDist) <= 0 || !calDraft.unit}
            onClick={() => {
              setCalibrationModalOpen(false);
              setCalStep(1);
              void applyTool('calibrate');
            }}
            sx={{ bgcolor: '#2563EB', '&:hover': { bgcolor: '#1D4ED8' } }}
          >
            Start Measuring →
          </Button>
        </DialogActions>
      </Dialog>
    </Dialog>
  );
};

export default DrawingViewer;
