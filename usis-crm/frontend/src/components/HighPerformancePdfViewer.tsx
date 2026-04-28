import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { 
  Alert,
  Box, 
  Modal, 
  Typography, 
  IconButton, 
  Toolbar, 
  Button,
  ButtonGroup,
  Paper,
  TextField,
  Menu,
  MenuItem,
  Checkbox,
  ListItemText,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Autocomplete,
  CircularProgress,
  Divider,
  Chip,
  Tooltip,
} from '@mui/material';
import {
  Close as CloseIcon,
  ZoomIn as ZoomInIcon,
  ZoomOut as ZoomOutIcon,
  FitScreen as FitPageIcon,
  Download as DownloadIcon,
  NavigateBefore as PrevIcon,
  NavigateNext as NextIcon,
  PanToolAlt as PanIcon,
  Straighten as RulerIcon,
  Timeline as StraightenIcon,
  CropFree as AreaIcon,
  LooksOne as CountIcon,
  Edit as AnnotateIcon,
  Save as SaveIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  LocationOn,
  Add as AddIcon,
  Lock as LockIcon,
  LockOpen as LockOpenIcon,
  InfoOutlined as InfoOutlinedIcon,
  VpnKey as VpnKeyIcon,
} from '@mui/icons-material';
import { materialsApi } from '../services/api';
import { activateLicenseKey, getLicenseState, type LicenseState } from '../services/licenseService';

// Configure PDF.js worker - always version-matched to installed pdfjs-dist
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface HighPerformancePdfViewerProps {
  pdfUrl: string;
  drawingId?: string | number;
  projectId?: string | number;
  initialPage?: number;
  focusTakeoffId?: string | number;
  focusTakeoffPage?: number;
  fileName?: string;
  sheetNumber?: string;
  sheetTitle?: string;
  onSaveDrawingInfo?: (sheetNumber: string, title: string) => Promise<void>;
  open?: boolean;
  onClose?: () => void;
  projectName?: string;
  projectLocation?: string;
  bidDueDate?: string;
  // Drawing-set flipper
  onPrevDrawing?: () => void;
  onNextDrawing?: () => void;
  drawingIndex?: number;   // 0-based
  totalDrawings?: number;
}

// Takeoff measurement types
type MeasurementTool = 'none' | 'linear' | 'area' | 'count' | 'annotate' | 'measure';

interface Point {
  x: number;
  y: number;
}

interface LinearMeasurement {
  id: string;
  backendId?: number;
  type: 'linear';
  isNonGraphical?: boolean;
  label?: string;
  location?: string;
  points: Point[];
  length: number;
  scale: number;
  page: number;
  unit: string;
  estimate_id?: number | null;
  materialItemCode?: string | null;
  heightFt?: number | null;
}

interface AreaMeasurement {
  id: string;
  backendId?: number;
  type: 'area';
  isNonGraphical?: boolean;
  label?: string;
  location?: string;
  points: Point[];
  area: number;
  scale: number;
  page: number;
  unit: string;
  estimate_id?: number | null;
  materialItemCode?: string | null;
}

interface Annotation {
  id: string;
  backendId?: number;
  type: 'annotation';
  label?: string;
  location?: string;
  point: Point;
  text: string;
  page: number;
}

interface MeasureMeasurement {
  id: string;
  type: 'measure';
  points: [Point, Point];
  length: number;  // total inches
  page: number;
  unit: string;    // always 'in'
  label?: string;
  location?: string;
}

type MarkerShape = 'circle' | 'square' | 'diamond' | 'triangle' | 'star';
type SortField = 'type' | 'label' | 'location' | 'estimate' | 'value';
type SortDirection = 'asc' | 'desc';

interface SortRule {
  field: SortField;
  direction: SortDirection;
}

const licenseStatusColor: Record<LicenseState['status'], string> = {
  licensed: '#34d399',
  trial: '#facc15',
  expired: '#f87171',
};

const MARKER_COLORS = [
  { label: 'Red',    value: '#EF4444' },
  { label: 'Blue',   value: '#2563EB' },
  { label: 'Green',  value: '#16A34A' },
  { label: 'Orange', value: '#EA580C' },
  { label: 'Purple', value: '#9333EA' },
  { label: 'Yellow', value: '#CA8A04' },
  { label: 'Teal',   value: '#0D9488' },
  { label: 'Pink',   value: '#DB2777' },
];

const MARKER_SHAPES: { label: string; value: MarkerShape; icon: string }[] = [
  { label: 'Circle',   value: 'circle',   icon: '⬤' },
  { label: 'Square',   value: 'square',   icon: '■' },
  { label: 'Diamond',  value: 'diamond',  icon: '◆' },
  { label: 'Triangle', value: 'triangle', icon: '▲' },
  { label: 'Star',     value: 'star',     icon: '★' },
];

interface CountMeasurement {
  id: string;
  backendId?: number;
  type: 'count';
  isNonGraphical?: boolean;
  label?: string;
  location?: string;
  point: Point;
  value: number;
  page: number;
  markerColor?: string;
  markerShape?: MarkerShape;
  canvasSize?: { width: number; height: number };
  estimate_id?: number | null;
  materialItemCode?: string | null;
}

interface MaterialOption {
  id: number;
  item_code: string;
  item_name: string;
  unit_of_measure: string;
  unit_cost: number;
  cost_code: string | null;
  estimated_install_time_hours?: number | null;
  install_time_unit?: string | null;
}

interface EstimateOption {
  id: number;
  estimate_number?: string | null;
  name?: string | null;
  title?: string | null;
  submission_state?: string | null;
  is_locked?: boolean;
}

const requiresHeightForMaterial = (material: MaterialOption | null | undefined): boolean => {
  if (!material) return false;
  const installUnit = String(material.install_time_unit || '').trim().toLowerCase();
  if (installUnit === 'sqft/hr') return true;
  const text = `${material.item_code || ''} ${material.item_name || ''} ${material.cost_code || ''}`.toLowerCase();
  return text.includes('rigid sheet') && text.includes('wall protection');
};

const HighPerformancePdfViewer: React.FC<HighPerformancePdfViewerProps> = ({
  pdfUrl,
  drawingId,
  projectId,
  initialPage,
  focusTakeoffId,
  focusTakeoffPage,
  fileName,
  sheetNumber: sheetNumberProp,
  sheetTitle: sheetTitleProp,
  onSaveDrawingInfo,
  open = false,
  onClose,
  projectName,
  projectLocation,
  bidDueDate,
  onPrevDrawing,
  onNextDrawing,
  drawingIndex,
  totalDrawings,
}) => {
  const viewerPaneRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<any>(null);
  const [pdf, setPdf] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [scale, setScale] = useState(0.5);
  const [loading, setLoading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const [savingTakeoffs, setSavingTakeoffs] = useState(false);
  const [importingTakeoffs, setImportingTakeoffs] = useState(false);
  
  // Takeoff and measurement state
  const [activeTool, setActiveTool] = useState<MeasurementTool>('none');
  const [activeLabel, setActiveLabel] = useState('');
  const [activeLocation, setActiveLocation] = useState('');
  const [activeMaterialItemCode, setActiveMaterialItemCode] = useState<string | null>(null);
  const [activeHeightFt, setActiveHeightFt] = useState<number | null>(null);
  const [activeMarkerColor, setActiveMarkerColor] = useState('#EF4444');
  const [activeMarkerShape, setActiveMarkerShape] = useState<MarkerShape>('circle');
  const [currentColorIndex, setCurrentColorIndex] = useState(0);
  const [currentShapeIndex, setCurrentShapeIndex] = useState(0);
const [measurements, setMeasurements] = useState<(LinearMeasurement | AreaMeasurement | CountMeasurement | Annotation | MeasureMeasurement)[]>([]);

  // Measure-tool in-progress first point
  const [measurePt1, setMeasurePt1] = useState<Point | null>(null);
  const measurePt1Ref = useRef<Point | null>(null);
  const measureMouseRef = useRef<Point | null>(null);

  // Takeoff setup dialog state
  const [takeoffDialogOpen, setTakeoffDialogOpen] = useState(false);
  const [pendingTool, setPendingTool] = useState<MeasurementTool>('none');
  const [dlgDrawingLabel, setDlgDrawingLabel] = useState('');
  const [dlgLocation, setDlgLocation] = useState('');
  const [dlgNonGraphical, setDlgNonGraphical] = useState(false);
  const [dlgManualQuantity, setDlgManualQuantity] = useState('1');
  const [dlgEstimateId, setDlgEstimateId] = useState<number | null>(null);
  const [dlgMarkerColor, setDlgMarkerColor] = useState('#EF4444');
  const [dlgMarkerShape, setDlgMarkerShape] = useState<MarkerShape>('circle');
  const [dlgSpec, setDlgSpec] = useState<string | null>(null);
  const [dlgItem, setDlgItem] = useState<MaterialOption | null>(null);
  const [dlgHeightFt, setDlgHeightFt] = useState('');
  const [specOptions, setSpecOptions] = useState<string[]>([]);
  const [itemOptions, setItemOptions] = useState<MaterialOption[]>([]);
  const [loadingSpecs, setLoadingSpecs] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);
  const [takeoffItemToAdd, setTakeoffItemToAdd] = useState<MaterialOption | null>(null);
  const [takeoffExtraItems, setTakeoffExtraItems] = useState<MaterialOption[]>([]);
  const [newItemFormOpen, setNewItemFormOpen] = useState(false);
  const [newItemSaving, setNewItemSaving] = useState(false);
  const [newItemError, setNewItemError] = useState<string | null>(null);
  const [newItemDraft, setNewItemDraft] = useState({
    item_code: '',
    item_name: '',
    cost_code: '',
    unit_of_measure: 'EA',
    unit_cost: '',
    estimated_install_time_hours: '',
    notes: '',
  });
  const [currentDrawing, setCurrentDrawing] = useState<Point[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [scaleFactor, setScaleFactor] = useState(1); // pixels per unit AT calScale zoom
  const [calScale, setCalScale] = useState(0.5);  // zoom level when calibration was saved
  const [calRealDist, setCalRealDist] = useState(0); // real-world distance in inches used for calibration
  const [scaleCalibrated, setScaleCalibrated] = useState(false);
  const [presetScaleKey, setPresetScaleKey] = useState<string>(''); // e.g. 'arch_1/4' when a preset is active
  // Two-point calibration state
  const [calibrating, setCalibrating] = useState<0|1|2>(0); // 0=off, 1=waiting pt1, 2=waiting pt2
  const calibratingRef = useRef<0|1|2>(0);
  const calPt1Ref = useRef<{x:number;y:number}|null>(null);
  const calMousePosRef = useRef<{x:number;y:number}|null>(null);
  const [savedCalPt1, setSavedCalPt1] = useState<{x:number;y:number}|null>(null);
  const [savedCalPt2, setSavedCalPt2] = useState<{x:number;y:number}|null>(null);
  const savedCalPt1Ref = useRef<{x:number;y:number}|null>(null);
  const savedCalPt2Ref = useRef<{x:number;y:number}|null>(null);
  const prevScaleRef = useRef<number>(0.5); // tracks previous scale for center-preserving zoom
  const wheelZoomingRef = useRef(false);   // true while wheel handler is managing its own scroll
  // After PDF re-renders at a new scale, restore scroll to this focal fraction
  const pendingFocalRef = useRef<{ fx: number; fy: number; screenX?: number; screenY?: number } | null>(null);
  const hasInitialCenteredRef = useRef(false); // true after first open center
  const [calPt1, setCalPt1] = useState<{x:number;y:number}|null>(null);
  const [calPt2, setCalPt2] = useState<{x:number;y:number}|null>(null);
  const [calDistDialogOpen, setCalDistDialogOpen] = useState(false);
  const [calDraft, setCalDraft] = useState<{ feet: string; inches: string }>({ feet: '', inches: '' });
  const [unit, setUnit] = useState('ft'); // measurement unit
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const panStartRef = useRef<Point | null>(null);
  const paneScrollStartRef = useRef<{ left: number; top: number } | null>(null);
  const isMountingRef = useRef(true);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedTakeoffsRef = useRef('');
  const saveInFlightRef = useRef(false);
  const queuedSaveRef = useRef<string | null>(null);
  const savingIndicatorStartedAtRef = useRef(0);
  const [selectedMeasurementId, setSelectedMeasurementId] = useState<string | null>(null);
  const [draggingMeasurementId, setDraggingMeasurementId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editEstimateId, setEditEstimateId] = useState<number | null>(null);
  const [editMarkerColor, setEditMarkerColor] = useState('#EF4444');
  const [editMarkerShape, setEditMarkerShape] = useState<MarkerShape>('circle');
  const [editSpec, setEditSpec] = useState<string | null>(null);
  const [editItem, setEditItem] = useState<MaterialOption | null>(null);
  const [editItemOptions, setEditItemOptions] = useState<MaterialOption[]>([]);
  const [loadingEditItems, setLoadingEditItems] = useState(false);
  const [estimateOptions, setEstimateOptions] = useState<EstimateOption[]>([]);
  const [loadingEstimates, setLoadingEstimates] = useState(false);
  const [linkedEstimateId, setLinkedEstimateId] = useState<number | null>(null);
  const [visibleEstimateIds, setVisibleEstimateIds] = useState<number[]>([]);
  const [showUnassignedTakeoffs, setShowUnassignedTakeoffs] = useState(true);
  const [sortRules, setSortRules] = useState<SortRule[]>([
    { field: 'type', direction: 'asc' },
    { field: 'label', direction: 'asc' },
  ]);
  const [filterMenuAnchorEl, setFilterMenuAnchorEl] = useState<null | HTMLElement>(null);
  const [createEstimateDialogOpen, setCreateEstimateDialogOpen] = useState(false);
  const [creatingEstimate, setCreatingEstimate] = useState(false);
  const [newEstimateTitle, setNewEstimateTitle] = useState(projectName ? `${projectName} Estimate` : 'New Estimate');
  const [leftPanelWidth, setLeftPanelWidth] = useState(360);
  const [isResizing, setIsResizing] = useState(false);
  const resizeStartXRef = useRef(0);
  const resizeStartWidthRef = useRef(0);
  const previousEstimateIdsRef = useRef<number[]>([]);
  const focusAppliedRef = useRef(false);
  const [licenseState, setLicenseState] = useState<LicenseState>(() => getLicenseState());
  const [licenseDialogOpen, setLicenseDialogOpen] = useState(false);
  const [aboutDialogOpen, setAboutDialogOpen] = useState(false);
  const [licenseInput, setLicenseInput] = useState('');
  const [licenseNotice, setLicenseNotice] = useState<string | null>(null);
  const [licenseSaving, setLicenseSaving] = useState(false);

  // Inline drawing info editing
  const [editingInfo, setEditingInfo] = useState(false);
  const [editSheetNumber, setEditSheetNumber] = useState('');
  const [editSheetTitle, setEditSheetTitle] = useState('');
  const [savingInfo, setSavingInfo] = useState(false);

  // Sync edit fields when the drawing changes
  useEffect(() => {
    setEditSheetNumber(sheetNumberProp || '');
    setEditSheetTitle(sheetTitleProp || '');
    setEditingInfo(false);
  }, [sheetNumberProp, sheetTitleProp, pdfUrl]);

  useEffect(() => {
    focusAppliedRef.current = false;
    setSelectedMeasurementId(null);
  }, [drawingId, pdfUrl, focusTakeoffId, focusTakeoffPage]);

  useEffect(() => {
    const next = getLicenseState();
    setLicenseState(next);
    setLicenseInput(next.key || '');

    const handleStorage = () => {
      setLicenseState(getLicenseState());
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const getEstimateDisplayTitle = useCallback((estimate?: EstimateOption | null) => {
    const title = (estimate?.title || '').trim();
    const name = (estimate?.name || '').trim();
    return title || name || '';
  }, []);

  const getEstimateDisplayLabel = useCallback((estimate?: EstimateOption | null) => {
    if (!estimate) return '';
    const numberPart = estimate.estimate_number ? String(estimate.estimate_number) : `Estimate ${estimate.id}`;
    const titlePart = getEstimateDisplayTitle(estimate);
    return `${numberPart}${titlePart ? ` — ${titlePart}` : ''}`;
  }, [getEstimateDisplayTitle]);

  const getMeasurementSortValue = useCallback((m: LinearMeasurement | AreaMeasurement | CountMeasurement | Annotation | MeasureMeasurement, field: SortField): string | number => {
    if (field === 'type') return (m.type || '').toLowerCase();
    if (field === 'label') return (m.label || '').toLowerCase();
    if (field === 'location') return (m.location || '').toLowerCase();
    if (field === 'estimate') {
      const estimate = estimateOptions.find((opt) => Number(opt.id) === Number((m as any).estimate_id));
      return getEstimateDisplayLabel(estimate).toLowerCase();
    }
    if (field === 'value') {
      if (m.type === 'count') return Number((m as CountMeasurement).value || 0);
      if (m.type === 'linear') return Number((m as LinearMeasurement).length || 0);
      if (m.type === 'area') return Number((m as AreaMeasurement).area || 0);
      return 0;
    }
    return '';
  }, [estimateOptions, getEstimateDisplayLabel]);

  // Keyboard: Left/Right arrows flip drawings, Up/Down flip pages within drawing
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      // Don't capture when user is typing in an input
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowLeft'  && onPrevDrawing) { e.preventDefault(); onPrevDrawing(); }
      if (e.key === 'ArrowRight' && onNextDrawing) { e.preventDefault(); onNextDrawing(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onPrevDrawing, onNextDrawing]);

  useEffect(() => {
    const ids = estimateOptions.map((opt) => Number(opt.id));
    setVisibleEstimateIds((prev) => {
      if (ids.length === 0) return [];
      if (prev.length === 0) {
        previousEstimateIdsRef.current = ids;
        return ids;
      }

      const previousKnown = previousEstimateIdsRef.current;
      const kept = prev.filter((id) => ids.includes(id));
      const newIds = ids.filter((id) => !previousKnown.includes(id));
      previousEstimateIdsRef.current = ids;
      return [...kept, ...newIds];
    });
  }, [estimateOptions]);

  function getSavableMeasurements(source: (LinearMeasurement | AreaMeasurement | CountMeasurement | Annotation | MeasureMeasurement)[]) {
    return source
      .filter((m) => m.type === 'linear' || m.type === 'area' || m.type === 'count')
      .map((m) => {
        if (m.type === 'linear') {
          return {
            type: 'linear',
            label: m.label || null,
            location: m.location || null,
            points: m.points,
            length: Number(m.length || 0),
            scale: m.scale,
            page: m.page,
            unit: m.unit,
            estimate_id: m.estimate_id || null,
          };
        }
        if (m.type === 'area') {
          return {
            type: 'area',
            label: m.label || null,
            location: m.location || null,
            points: m.points,
            area: Number(m.area || 0),
            scale: m.scale,
            page: m.page,
            unit: m.unit,
            estimate_id: m.estimate_id || null,
          };
        }
        return {
          type: 'count',
          label: m.label || null,
          location: m.location || null,
          point: m.point,
          value: m.value,
          page: m.page,
          markerColor: m.markerColor || '#EF4444',
          markerShape: m.markerShape || 'circle',
          estimate_id: m.estimate_id || null,
        };
      });
  }

  function getSavableMeasurementsSignature(source: (LinearMeasurement | AreaMeasurement | CountMeasurement | Annotation | MeasureMeasurement)[]) {
    return JSON.stringify(getSavableMeasurements(source));
  }

  // Autosave only when there are real unsaved takeoff changes
  useEffect(() => {
    if (isMountingRef.current) return;
    if (!drawingId) return;
    if (draggingMeasurementId || isDrawing || isPanning || isResizing || isRendering) return;
    const currentSignature = getSavableMeasurementsSignature(measurements);
    if (currentSignature === lastSavedTakeoffsRef.current) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      void saveTakeoffsToDatabase();
    }, 1200);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [measurements, draggingMeasurementId, isDrawing, isPanning, isResizing, isRendering]);

  useEffect(() => {
    if (!pdfUrl || !open) return;

    const loadPDF = async () => {
      setLoading(true);
      setError(null);
      try {
        console.log('Loading PDF from URL:', pdfUrl);
        
        // Get authentication token (legacy + current key support)
        const token = localStorage.getItem('token') || localStorage.getItem('authToken');
        
        if (!token) {
          setError('Please log in to view PDF files');
          setLoading(false);
          return;
        }

        // Fetch the PDF file with authentication headers
        console.log('Fetching PDF with token...');
        const response = await fetch(pdfUrl, {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (!response.ok) {
          if (response.status === 401) {
            setError('Authentication required. Please log in again.');
          } else {
            setError(`Failed to fetch PDF: ${response.status} ${response.statusText}`);
          }
          setLoading(false);
          return;
        }

        console.log('PDF fetch successful, converting to array buffer...');
        // Convert to array buffer
        const arrayBuffer = await response.arrayBuffer();
        console.log('Array buffer size:', arrayBuffer.byteLength);
        
        // Load the PDF from array buffer with better configuration
        const loadingTask = pdfjsLib.getDocument({
          data: arrayBuffer,
          useSystemFonts: false,
          disableFontFace: false,
          standardFontDataUrl: 'https://unpkg.com/pdfjs-dist@3.11.174/standard_fonts/',
          cMapUrl: 'https://unpkg.com/pdfjs-dist@3.11.174/cmaps/',
          cMapPacked: true,
        });
        
        console.log('Loading PDF document...');
        const pdfDoc = await loadingTask.promise;
        console.log('PDF loaded successfully, pages:', pdfDoc.numPages);
        
        setPdf(pdfDoc);
        setTotalPages(pdfDoc.numPages);
        setCurrentPage(Math.max(1, Number(initialPage || 1)));
      } catch (error) {
        console.error('Error loading PDF:', error);
        setError(error instanceof Error ? error.message : 'Failed to load PDF document');
      } finally {
        setLoading(false);
      }
    };

    loadPDF();

    // Cleanup function
    return () => {
      if (pdf) {
        pdf.destroy();
      }
      setIsRendering(false);
    };
  }, [pdfUrl, open, initialPage]); // Removed pdf from dependencies to prevent infinite loop

  useEffect(() => {
    if (!pdf || !canvasRef.current) return;
    let disposed = false;

    const renderPage = async () => {
      try {
        if (renderTaskRef.current) {
          try { renderTaskRef.current.cancel(); } catch (_) {}
          renderTaskRef.current = null;
        }

        setIsRendering(true);
        setError(null);
        
        const pageObject = await pdf.getPage(currentPage);
        const viewport = pageObject.getViewport({ scale });
        
        const canvas = canvasRef.current;
        if (!canvas) {
          setIsRendering(false);
          return;
        }

        const context = canvas.getContext('2d');
        if (!context) {
          setIsRendering(false);
          return;
        }
        
        // Set canvas dimensions
        canvas.height = viewport.height;
        canvas.width = viewport.width;

        // Update overlay canvas size
        const overlay = overlayCanvasRef.current;
        if (overlay) {
          overlay.height = viewport.height;
          overlay.width = viewport.width;
        }
        
        // Clear the canvas
        context.clearRect(0, 0, canvas.width, canvas.height);
        
        // Render the page
        const renderContext = {
          canvasContext: context,
          viewport: viewport,
          canvas: canvas
        };

        const task = pageObject.render(renderContext);
        renderTaskRef.current = task;
        await task.promise;
        if (disposed) return;
        
        // Render measurements after page is rendered
        renderMeasurements();

        // Restore scroll focal point after zoom re-render
        const pane = viewerPaneRef.current;
        if (pane) {
          if (pendingFocalRef.current) {
            const { fx, fy, screenX, screenY } = pendingFocalRef.current;
            const offsetX = screenX ?? pane.clientWidth  / 2;
            const offsetY = screenY ?? pane.clientHeight / 2;
            pane.scrollLeft = fx * pane.scrollWidth  - offsetX;
            pane.scrollTop  = fy * pane.scrollHeight - offsetY;
            pendingFocalRef.current = null;
          } else if (!hasInitialCenteredRef.current) {
            // First open — fit page to screen
            const paneW = pane.clientWidth - 32;
            const paneH = pane.clientHeight - 32;
            const rawW = canvas.width;
            const rawH = canvas.height;
            if (rawW && rawH && scale > 0) {
              const naturalW = rawW / scale;
              const naturalH = rawH / scale;
              const fitScale = Math.min(paneW / naturalW, paneH / naturalH);
              const clampedFit = Math.max(0.1, Math.min(3.0, fitScale));
              if (Math.abs(clampedFit - scale) > 0.01) {
                setScale(clampedFit);
              } else {
                pane.scrollLeft = (pane.scrollWidth - pane.clientWidth) / 2;
                pane.scrollTop  = (pane.scrollHeight - pane.clientHeight) / 2;
              }
            }
            hasInitialCenteredRef.current = true;
          }
        }
        
      } catch (error: any) {
        if (error?.name !== 'RenderingCancelledException') {
          console.error('Error rendering page:', error);
          setError('Failed to render PDF page');
        }
      } finally {
        if (!disposed) {
          setIsRendering(false);
        }
        renderTaskRef.current = null;
      }
    };

    renderPage();

    return () => {
      disposed = true;
      if (renderTaskRef.current) {
        try { renderTaskRef.current.cancel(); } catch (_) {}
        renderTaskRef.current = null;
      }
    };
  }, [pdf, currentPage, scale]);

  // Center-preserving zoom: capture viewport focal fraction BEFORE the canvas re-renders.
  // The actual scroll restoration happens inside renderPage after the new canvas is ready.
  useEffect(() => {
    const pane = viewerPaneRef.current;
    const oldScale = prevScaleRef.current;
    prevScaleRef.current = scale;
    if (!pane || oldScale === 0 || oldScale === scale) return;
    if (wheelZoomingRef.current) return; // wheel handler manages its own scroll
    // Capture the content fraction at the current viewport center
    const fx = (pane.scrollLeft + pane.clientWidth  / 2) / pane.scrollWidth;
    const fy = (pane.scrollTop  + pane.clientHeight / 2) / pane.scrollHeight;
    pendingFocalRef.current = { fx, fy };
  }, [scale]);

  useEffect(() => {
    renderMeasurements();
  }, [measurements, currentPage]);

  useEffect(() => {
    renderMeasurements();
  }, [calPt1, calPt2, savedCalPt1, savedCalPt2, scaleFactor, unit, scale, calScale]);

  const handlePrevPage = () => {
    if (currentPage > 1 && !isRendering) {
      setCurrentPage(currentPage - 1);
    }
  };

  const handleNextPage = () => {
    if (currentPage < totalPages && !isRendering) {
      setCurrentPage(currentPage + 1);
    }
  };

  const handleZoomIn = () => {
    if (!isRendering) {
      setScale(prev => Math.min(prev * 1.2, 3.0));
    }
  };

  const handleZoomOut = () => {
    if (!isRendering) {
      setScale(prev => Math.max(prev / 1.2, 0.01));
    }
  };

  const handleFitPage = () => {
    if (isRendering) return;
    const pane = viewerPaneRef.current;
    const canvas = canvasRef.current;
    if (!pane || !canvas) return;
    const paneW = pane.clientWidth - 32;
    const paneH = pane.clientHeight - 32;
    const canvasW = canvas.width / (window.devicePixelRatio || 1);
    const canvasH = canvas.height / (window.devicePixelRatio || 1);
    if (!canvasW || !canvasH) return;
    const fitScale = Math.min(paneW / (canvasW / scale), paneH / (canvasH / scale));
    setScale(Math.max(0.01, Math.min(3.0, fitScale)));
  };

  const applyWheelZoom = (deltaY: number) => {
    if (isRendering) return;
    if (deltaY < 0) {
      setScale(prev => Math.min(prev * 1.1, 3.0));
    } else if (deltaY > 0) {
      setScale(prev => Math.max(prev / 1.1, 0.01));
    }
  };

  const authHeaders = useMemo(() => {
    const token = localStorage.getItem('token') || localStorage.getItem('authToken');
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const takeoffToMeasurement = (item: any): LinearMeasurement | AreaMeasurement | CountMeasurement | null => {
    const type = String(item?.type || '').toLowerCase();
    const geometry = (item?.geometry && typeof item.geometry === 'object') ? item.geometry : {};
    const page = Number(item?.page_number || 1);
    const estimate_id = item?.estimate_id ? Number(item.estimate_id) : null;

    const geoLabel = geometry?.label ? String(geometry.label) : undefined;
    const geoLocation = geometry?.location ? String(geometry.location) : undefined;

    if (type === 'linear') {
      const isNonGraphical = Boolean(geometry?.non_graphical);
      const points = Array.isArray(geometry.points)
        ? geometry.points
        : (geometry?.pdfPoints ? [
          { x: Number(geometry.pdfPoints.x1 || 0), y: Number(geometry.pdfPoints.y1 || 0) },
          { x: Number(geometry.pdfPoints.x2 || 0), y: Number(geometry.pdfPoints.y2 || 0) },
        ] : []);
      if (points.length < 2 && !isNonGraphical) return null;
      return {
        id: `db-${item.id}`,
        backendId: Number(item.id),
        type: 'linear',
        isNonGraphical,
        label: geoLabel,
        location: geoLocation,
        points: points.length >= 2 ? [points[0], points[1]] : [],
        length: Number(item.quantity || 0),
        scale: scaleFactor,
        page,
        unit: String(item.unit || unit),
        estimate_id,
        materialItemCode: item.material_item_code ? String(item.material_item_code) : null,
        heightFt: geometry?.height_ft != null ? Number(geometry.height_ft) : null,
      };
    }

    if (type === 'area') {
      const isNonGraphical = Boolean(geometry?.non_graphical);
      const points = Array.isArray(geometry.points) ? geometry.points : [];
      if (points.length < 3 && !isNonGraphical) return null;
      return {
        id: `db-${item.id}`,
        backendId: Number(item.id),
        type: 'area',
        isNonGraphical,
        label: geoLabel,
        location: geoLocation,
        points,
        area: Number(item.quantity || 0),
        scale: scaleFactor,
        page,
        unit: String(item.unit || unit).replace(/^sq\s+/i, ''),
        estimate_id,
        materialItemCode: item.material_item_code ? String(item.material_item_code) : null,
      };
    }

    if (type === 'count') {
      const isNonGraphical = Boolean(geometry?.non_graphical);
      const point = geometry?.point || { x: 0, y: 0 };
      const canvasSize = geometry?.canvasSize && typeof geometry.canvasSize === 'object'
        ? {
            width: Number(geometry.canvasSize.width || 0),
            height: Number(geometry.canvasSize.height || 0),
          }
        : undefined;
      const rawPoint = { x: Number(point.x || 0), y: Number(point.y || 0) };
      const normalizedPoint = (rawPoint.x >= 0 && rawPoint.x <= 1 && rawPoint.y >= 0 && rawPoint.y <= 1)
        ? rawPoint
        : (canvasSize?.width && canvasSize?.height)
          ? { x: rawPoint.x / canvasSize.width, y: rawPoint.y / canvasSize.height }
          : rawPoint;
      return {
        id: `db-${item.id}`,
        backendId: Number(item.id),
        type: 'count',
        isNonGraphical,
        label: geoLabel,
        location: geoLocation,
        point: isNonGraphical ? { x: -1, y: -1 } : normalizedPoint,
        value: Number(geometry?.value || 1),
        page,
        markerColor: geometry?.markerColor ? String(geometry.markerColor) : '#EF4444',
        markerShape: (geometry?.markerShape as MarkerShape) || 'circle',
        canvasSize,
        estimate_id,
        materialItemCode: item.material_item_code ? String(item.material_item_code) : null,
      };
    }

    return null;
  };

  const loadTakeoffs = async () => {
    if (!drawingId || !open) return;
    isMountingRef.current = true;
    try {
      const response = await fetch(`/api/drawings/${drawingId}/takeoffs`, { headers: authHeaders });
      const payload = await response.json();
      if (!response.ok || !payload?.success) return;
      const loaded: (LinearMeasurement | AreaMeasurement | CountMeasurement)[] = (payload.data || [])
        .map((item: any) => takeoffToMeasurement(item))
        .filter(Boolean) as any;
      lastSavedTakeoffsRef.current = getSavableMeasurementsSignature(loaded);
      setMeasurements((prev) => {
        const annotations = prev.filter((m) => m.type === 'annotation') as Annotation[];
        return [...loaded, ...annotations];
      });
    } catch (_) {
      // non-fatal
    } finally {
      // Allow autosave to trigger for any changes after initial load
      setTimeout(() => { isMountingRef.current = false; }, 0);
    }
  };

  const loadCalibration = async () => {
    if (!drawingId || !open) return;
    try {
      const response = await fetch(`/api/drawings/${drawingId}/calibration?page_number=${currentPage}`, { headers: authHeaders });
      const payload = await response.json();
      if (!response.ok || !payload?.success || !payload.data?.calibrated) return;
      const d = payload.data;
      // pixel_length = pixels per inch at calScale zoom stored in cal_meta
      const meta = d.cal_meta || {};
      const savedScale = parseFloat(meta.cal_scale) || 0.5;
      const sf = parseFloat(d.pixel_length) || 0;
      if (sf <= 0) return;
      setScaleFactor(sf);
      setCalScale(savedScale);
      setCalRealDist(parseFloat(meta.real_dist_inches) || 0);
      setUnit(d.unit || 'in');
      setScaleCalibrated(true);
      setPresetScaleKey(meta.preset_key || '');
      // Restore saved calibration line points if stored in meta
      if (meta.pt1 && meta.pt2) {
        const pt1 = meta.pt1 as { x: number; y: number };
        const pt2 = meta.pt2 as { x: number; y: number };
        setSavedCalPt1(pt1); savedCalPt1Ref.current = pt1;
        setSavedCalPt2(pt2); savedCalPt2Ref.current = pt2;
      }
    } catch (_) {
      // non-fatal
    }
  };

  useEffect(() => {
    void loadTakeoffs();
    // Reset calibration state before loading so stale values don't show while fetching
    setScaleCalibrated(false);
    setCalRealDist(0);
    setSavedCalPt1(null); savedCalPt1Ref.current = null;
    setSavedCalPt2(null); savedCalPt2Ref.current = null;
    void loadCalibration();
  }, [drawingId, open, currentPage]);

  useEffect(() => {
    if (!open || !focusTakeoffId) return;

    const targetPage = Number(focusTakeoffPage || 0);
    if (targetPage > 0 && currentPage !== targetPage) {
      setCurrentPage(targetPage);
      return;
    }

    const targetId = String(focusTakeoffId);
    const selected = measurements.find((m) => m.id === targetId || String((m as any).backendId || '') === targetId);
    if (!selected || focusAppliedRef.current) return;

    const centerPoint = getMeasurementCenterPoint(selected as LinearMeasurement | AreaMeasurement | CountMeasurement);
    const canvas = overlayCanvasRef.current || canvasRef.current;
    const canvasWidth = Number(canvas?.width || 0);
    const canvasHeight = Number(canvas?.height || 0);
    if (!centerPoint || !canvasWidth || !canvasHeight) return;

    focusAppliedRef.current = true;
    setSelectedMeasurementId(selected.id);
    pendingFocalRef.current = {
      fx: Math.max(0, Math.min(1, centerPoint.x / canvasWidth)),
      fy: Math.max(0, Math.min(1, centerPoint.y / canvasHeight)),
    };
  }, [open, focusTakeoffId, focusTakeoffPage, currentPage, measurements]);

  useEffect(() => {
    if (!selectedMeasurementId) return;
    const selected = measurements.find((m) => m.id === selectedMeasurementId);
    if (!selected || selected.type !== 'count') return;
    const count = selected as CountMeasurement;
    setEditLabel(count.label || '');
    setEditLocation(count.location || '');
    setEditEstimateId(count.estimate_id ?? null);
    setEditMarkerColor(count.markerColor || '#EF4444');
    setEditMarkerShape(count.markerShape || 'circle');
    setEditSpec(null);
    setEditItem(null);
    setEditItemOptions([]);
  }, [selectedMeasurementId, measurements]);

  useEffect(() => {
    if (!selectedMeasurementId) return;
    const exists = measurements.some((m) => m.id === selectedMeasurementId);
    if (!exists) setSelectedMeasurementId(null);
  }, [measurements, selectedMeasurementId]);

  const loadEstimates = useCallback(async () => {
    if (!projectId) return;
    setLoadingEstimates(true);
    try {
      const res = await fetch(`/api/estimates/project/${projectId}`, { headers: authHeaders });
      const payload = await res.json();
      const rows = Array.isArray(payload?.data) ? (payload.data as EstimateOption[]) : [];
      setEstimateOptions(rows);

      if (rows.length > 0) {
        setLinkedEstimateId((prev) => {
          if (prev && rows.some((r) => Number(r.id) === Number(prev))) return prev;
          return Number(rows[0].id);
        });
        setCreateEstimateDialogOpen(false);
      } else {
        setLinkedEstimateId(null);
        // Don't auto-open the dialog here — it opens when the user tries to start a takeoff
      }
    } catch (_) {
      setEstimateOptions([]);
      setLinkedEstimateId(null);
    } finally {
      setLoadingEstimates(false);
    }
  }, [projectId, authHeaders]);

  useEffect(() => {
    if (!open || !projectId) return;
    void loadEstimates();
  }, [open, projectId, loadEstimates]);

  useEffect(() => {
    if (!open || !projectId) return;

    const handleVisibilityOrFocus = () => {
      void loadEstimates();
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [open, projectId, loadEstimates]);

  // ---- Takeoff Setup Dialog helpers ----
  const fetchSpecOptions = useCallback(async () => {
    setLoadingSpecs(true);
    try {
      // Primary: load spec sections assigned to this project
      if (projectId) {
        const res = await fetch(`/api/job-cost-codes/project/${projectId}/selected`, { headers: authHeaders });
        const payload = await res.json();
        if (res.ok && Array.isArray(payload?.data) && payload.data.length > 0) {
          const codes = (payload.data as { code: string; title: string }[])
            .map((c) => c.code)
            .filter(Boolean)
            .sort();
          setSpecOptions(codes);
          setLoadingSpecs(false);
          return;
        }
      }
      // Fallback: unique cost_code values from all materials
      const res = await fetch('/api/materials?include_inactive=false', { headers: authHeaders });
      const payload = await res.json();
      if (res.ok && payload?.success) {
        const codes = Array.from(
          new Set(
            (payload.data as MaterialOption[])
              .map((m) => m.cost_code)
              .filter((c): c is string => !!c)
          )
        ).sort();
        setSpecOptions(codes);
      }
    } catch (_) {
      // non-fatal
    } finally {
      setLoadingSpecs(false);
    }
  }, [projectId]);

  const fetchItemOptions = useCallback(async (spec: string, tool?: MeasurementTool) => {
    if (!spec) { setItemOptions([]); return; }
    setLoadingItems(true);
    try {
      const tt = tool === 'count' ? 'count' : tool === 'area' ? 'area' : tool === 'linear' ? 'linear' : '';
      const ttParam = tt ? `&takeoff_type=${tt}` : '';
      const res = await fetch(`/api/materials?cost_code=${encodeURIComponent(spec)}&include_inactive=false${ttParam}`, { headers: authHeaders });
      const payload = await res.json();
      if (res.ok && payload?.success) {
        setItemOptions(payload.data as MaterialOption[]);
      }
    } catch (_) {
      // non-fatal
    } finally {
      setLoadingItems(false);
    }
  }, []);

  const fetchEditItemOptions = useCallback(async (spec: string, tool?: MeasurementTool) => {
    if (!spec) { setEditItemOptions([]); return; }
    setLoadingEditItems(true);
    try {
      const tt = tool === 'count' ? 'count' : tool === 'area' ? 'area' : tool === 'linear' ? 'linear' : '';
      const ttParam = tt ? `&takeoff_type=${tt}` : '';
      const res = await fetch(`/api/materials?cost_code=${encodeURIComponent(spec)}&include_inactive=false${ttParam}`, { headers: authHeaders });
      const payload = await res.json();
      if (res.ok && payload?.success) {
        setEditItemOptions(payload.data as MaterialOption[]);
      }
    } catch (_) {
      // non-fatal
    } finally {
      setLoadingEditItems(false);
    }
  }, []);

  const resetTakeoffDialog = useCallback(() => {
    setTakeoffDialogOpen(false);
    setDlgHeightFt('');
    setTakeoffItemToAdd(null);
    setTakeoffExtraItems([]);
    setNewItemFormOpen(false);
    setNewItemSaving(false);
    setNewItemError(null);
    setNewItemDraft({
      item_code: '',
      item_name: '',
      cost_code: '',
      unit_of_measure: 'EA',
      unit_cost: '',
      estimated_install_time_hours: '',
      notes: '',
    });
  }, []);

  const suggestNewItemCode = useCallback((value: string) => {
    const token = String(value || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return token.slice(0, 50);
  }, []);

  const summarizeTakeoffItems = useCallback((items: Array<MaterialOption | null | undefined>) => {
    const labels = items
      .filter((item): item is MaterialOption => !!item)
      .map((item) => `${item.item_code} – ${item.item_name}`.trim())
      .filter(Boolean);
    return labels.length > 0 ? labels.join(' • ') : '';
  }, []);

  const addTakeoffItem = useCallback(() => {
    if (!takeoffItemToAdd) return;
    setTakeoffExtraItems((prev) => (
      prev.some((item) => item.id === takeoffItemToAdd.id)
        ? prev
        : [...prev, takeoffItemToAdd]
    ));
    setTakeoffItemToAdd(null);
  }, [takeoffItemToAdd]);

  const createNewMaterialFromDialog = useCallback(async () => {
    const itemName = newItemDraft.item_name.trim();
    const itemCode = (newItemDraft.item_code.trim() || suggestNewItemCode(itemName)).trim();
    const costCode = newItemDraft.cost_code.trim() || dlgSpec || '';

    if (!itemName) {
      setNewItemError('Item name is required.');
      return;
    }
    if (!itemCode) {
      setNewItemError('Item code is required.');
      return;
    }

    setNewItemSaving(true);
    setNewItemError(null);
    try {
      const response = await materialsApi.create({
        item_code: itemCode,
        item_name: itemName,
        unit_of_measure: newItemDraft.unit_of_measure.trim() || 'EA',
        cost_code: costCode || undefined,
        unit_cost: Number(newItemDraft.unit_cost || 0),
        estimated_install_time_hours: Number(newItemDraft.estimated_install_time_hours || 0),
        notes: newItemDraft.notes.trim() || undefined,
      });

      const created = (response?.data || {}) as any;
      const createdOption: MaterialOption = {
        id: Number(created.id || Date.now()),
        item_code: String(created.item_code || itemCode),
        item_name: String(created.item_name || itemName),
        unit_of_measure: String(created.unit_of_measure || newItemDraft.unit_of_measure || 'EA'),
        unit_cost: Number(created.unit_cost || newItemDraft.unit_cost || 0),
        cost_code: created.cost_code ? String(created.cost_code) : (costCode || null),
        estimated_install_time_hours: created.estimated_install_time_hours != null
          ? Number(created.estimated_install_time_hours)
          : (newItemDraft.estimated_install_time_hours !== '' ? Number(newItemDraft.estimated_install_time_hours) : null),
        install_time_unit: created.install_time_unit ?? undefined,
      };

      setDlgItem(createdOption);
      if (createdOption.cost_code) {
        setDlgSpec(createdOption.cost_code);
      }
      setItemOptions((prev) => [createdOption, ...prev.filter((opt) => opt.id !== createdOption.id)]);
      setNewItemFormOpen(false);
      setNewItemDraft({
        item_code: '',
        item_name: '',
        cost_code: '',
        unit_of_measure: 'EA',
        unit_cost: '',
        estimated_install_time_hours: '',
        notes: '',
      });
    } catch (err: any) {
      setNewItemError(err?.response?.data?.message || err?.message || 'Failed to create item');
    } finally {
      setNewItemSaving(false);
    }
  }, [dlgSpec, newItemDraft, suggestNewItemCode]);

  useEffect(() => {
    if (open) void fetchSpecOptions();
  }, [open, fetchSpecOptions]);

  const findHitCountMeasurement = (point: Point): CountMeasurement | null => {
    const tolerance = 14;
    const pageCounts = measurements
      .filter((m) => m.type === 'count' && m.page === currentPage) as CountMeasurement[];
    for (let i = pageCounts.length - 1; i >= 0; i--) {
      const c = pageCounts[i];
      const d = calculateDistance(point, projectPointToCanvas(c.point, c.canvasSize));
      if (d <= tolerance) return c;
    }
    return null;
  };

  const applyCountEdits = () => {
    if (!selectedMeasurementId) return;
    const selectedEstimate = estimateOptions.find((opt) => Number(opt.id) === Number(editEstimateId));
    if (selectedEstimate?.is_locked) {
      const lockedLabel = getEstimateDisplayTitle(selectedEstimate) || `Estimate ${selectedEstimate.id}`;
      setError(`Cannot change locked estimate "${lockedLabel}"`);
      return;
    }
    const newLabel = editItem ? `${editItem.item_code} – ${editItem.item_name}` : editLabel;
    setMeasurements((prev) => prev.map((m) => {
      if (m.id !== selectedMeasurementId || m.type !== 'count') return m;
      return {
        ...(m as CountMeasurement),
        label: newLabel || undefined,
        location: editLocation || undefined,
        markerColor: editMarkerColor,
        markerShape: editMarkerShape,
        estimate_id: editEstimateId,
      };
    }));
    // Clear selection and reset edit state
    setSelectedMeasurementId(null);
    setEditLabel('');
    setEditLocation('');
    setEditEstimateId(null);
    setEditMarkerColor('#EF4444');
    setEditMarkerShape('circle');
    setEditSpec(null);
    setEditItem(null);
  };

  const handleResizeStart = (e: React.MouseEvent) => {
    setIsResizing(true);
    resizeStartXRef.current = e.clientX;
    resizeStartWidthRef.current = leftPanelWidth;
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const delta = e.clientX - resizeStartXRef.current;
      const newWidth = Math.max(250, Math.min(600, resizeStartWidthRef.current + delta));
      setLeftPanelWidth(newWidth);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    if (isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isResizing]);

  const openTakeoffDialog = (tool: MeasurementTool) => {
    if (tool === 'none') { setActiveTool('none'); return; }
    if (!linkedEstimateId) {
      setCreateEstimateDialogOpen(true);
      return;
    }
    
    // Auto-cycle to next color and shape
    const nextColorIndex = (currentColorIndex + 1) % MARKER_COLORS.length;
    const nextShapeIndex = (currentShapeIndex + 1) % MARKER_SHAPES.length;
    const nextColor = MARKER_COLORS[nextColorIndex].value;
    const nextShape = MARKER_SHAPES[nextShapeIndex].value;
    
    setCurrentColorIndex(nextColorIndex);
    setCurrentShapeIndex(nextShapeIndex);
    
    setPendingTool(tool);
    setDlgDrawingLabel('');
    setDlgLocation(activeLocation);
    setDlgNonGraphical(false);
    setDlgManualQuantity('1');
    setDlgEstimateId(linkedEstimateId);
    setDlgMarkerColor(nextColor);
    setDlgMarkerShape(nextShape);
    setDlgSpec(null);
    setDlgItem(null);
    setTakeoffItemToAdd(null);
    setTakeoffExtraItems([]);
    setItemOptions([]);
    setNewItemFormOpen(false);
    setNewItemError(null);
    setNewItemDraft({
      item_code: '',
      item_name: '',
      cost_code: '',
      unit_of_measure: 'EA',
      unit_cost: '',
      estimated_install_time_hours: '',
      notes: '',
    });
    void fetchSpecOptions();
    setTakeoffDialogOpen(true);
  };

  const confirmTakeoffDialog = () => {
    if (!dlgEstimateId) {
      setError('Select an estimate for this takeoff.');
      return;
    }
    const selectedEstimate = estimateOptions.find((opt) => Number(opt.id) === Number(dlgEstimateId));
    if (selectedEstimate?.is_locked) {
      const lockedLabel = getEstimateDisplayTitle(selectedEstimate) || `Estimate ${selectedEstimate.id}`;
      setError(`Cannot add takeoff to locked estimate "${lockedLabel}"`);
      return;
    }

    const selectedMaterial = dlgItem || takeoffExtraItems[0] || null;
    const label = summarizeTakeoffItems([dlgItem, ...takeoffExtraItems]) || dlgDrawingLabel;
    setLinkedEstimateId(dlgEstimateId);
    setActiveLabel(label);
    setActiveLocation(dlgLocation);
    setActiveMarkerColor(dlgMarkerColor);
    setActiveMarkerShape(dlgMarkerShape);
    setActiveMaterialItemCode(selectedMaterial?.item_code ?? null);
    setActiveHeightFt(requiresHeightForMaterial(selectedMaterial) && dlgHeightFt ? Number(dlgHeightFt) || null : null);
    if (dlgNonGraphical) {
      const manualQty = Math.max(0, Number(dlgManualQuantity || 0));
      if (!manualQty) {
        setError('Enter a quantity greater than 0 for a non-graphical takeoff.');
        return;
      }

      if (pendingTool === 'linear') {
        const newMeasurement: LinearMeasurement = {
          id: generateId(),
          type: 'linear',
          isNonGraphical: true,
          label: label || undefined,
          location: dlgLocation || undefined,
          points: [],
          length: manualQty,
          scale: scaleFactor,
          page: currentPage,
          unit,
          estimate_id: dlgEstimateId,
          materialItemCode: selectedMaterial?.item_code ?? null,
          heightFt: null,
        };
        setMeasurements((prev) => [...prev, newMeasurement]);
      } else if (pendingTool === 'area') {
        const newMeasurement: AreaMeasurement = {
          id: generateId(),
          type: 'area',
          isNonGraphical: true,
          label: label || undefined,
          location: dlgLocation || undefined,
          points: [],
          area: manualQty,
          scale: scaleFactor,
          page: currentPage,
          unit,
          estimate_id: dlgEstimateId,
          materialItemCode: selectedMaterial?.item_code ?? null,
        };
        setMeasurements((prev) => [...prev, newMeasurement]);
      } else if (pendingTool === 'count') {
        const newMeasurement: CountMeasurement = {
          id: generateId(),
          type: 'count',
          isNonGraphical: true,
          label: label || undefined,
          location: dlgLocation || undefined,
          point: { x: -1, y: -1 },
          value: manualQty,
          page: currentPage,
          markerColor: dlgMarkerColor,
          markerShape: dlgMarkerShape,
          estimate_id: dlgEstimateId,
          materialItemCode: selectedMaterial?.item_code ?? null,
        };
        setMeasurements((prev) => [...prev, newMeasurement]);
      }

      setActiveTool('none');
    } else {
      setActiveTool(pendingTool);
    }
    setTakeoffDialogOpen(false);
  };

  const saveTakeoffsToDatabase = async (): Promise<void> => {
    if (!drawingId) return;
    const signatureToSave = getSavableMeasurementsSignature(measurements);

    if (signatureToSave === lastSavedTakeoffsRef.current) return;

    if (saveInFlightRef.current) {
      queuedSaveRef.current = signatureToSave;
      return;
    }

    saveInFlightRef.current = true;
    savingIndicatorStartedAtRef.current = Date.now();
    setSavingTakeoffs(true);
    try {
      const takeoffs = measurements.filter((m) => m.type === 'linear' || m.type === 'area' || m.type === 'count');
      const items = takeoffs.map((m) => {
        if (m.type === 'linear') {
          const heightFt = Number((m as LinearMeasurement).heightFt || 0);
          const linearLength = Number(m.length || 0);
          const quantity = heightFt > 0 ? linearLength * heightFt : linearLength;
          const unitValue = heightFt > 0 ? 'sqft' : m.unit;
          const description = m.label
            ? (heightFt > 0 ? `${m.label} · ${linearLength.toFixed(2)} LF × ${heightFt.toFixed(2)} FT` : m.label)
            : (heightFt > 0 ? `Linear takeoff · ${linearLength.toFixed(2)} LF × ${heightFt.toFixed(2)} FT` : `Linear takeoff · ${linearLength.toFixed(2)} ${m.unit}`);
          return {
            id: m.backendId,
            estimate_id: m.estimate_id ?? null,
            type: 'linear',
            quantity,
            unit: unitValue,
            description,
            geometry: {
              points: m.points,
              label: m.label || null,
              location: m.location || null,
              height_ft: heightFt > 0 ? heightFt : null,
              non_graphical: Boolean(m.isNonGraphical),
            },
            color: '#2563EB',
            page_number: m.page,
            material_item_code: m.materialItemCode ?? null,
          };
        }
        if (m.type === 'area') {
          return {
            id: m.backendId,
            estimate_id: m.estimate_id ?? null,
            type: 'area',
            quantity: Number(m.area || 0),
            unit: `sq ${m.unit}`,
            description: m.label || `Area takeoff · ${m.area.toFixed(2)} sq ${m.unit}`,
            geometry: {
              points: m.points,
              label: m.label || null,
              location: m.location || null,
              non_graphical: Boolean(m.isNonGraphical),
            },
            color: '#16A34A',
            page_number: m.page,
            material_item_code: m.materialItemCode ?? null,
          };
        }
        return {
          id: m.backendId,
          estimate_id: m.estimate_id ?? null,
          type: 'count',
          quantity: m.isNonGraphical ? Number(m.value || 0) : 1,
          unit: 'ea',
          description: m.label || 'Count takeoff',
          geometry: {
            point: m.point,
            canvasSize: m.canvasSize || getCanvasSize(),
            value: m.value,
            label: m.label || null,
            location: m.location || null,
            markerColor: m.markerColor || null,
            markerShape: m.markerShape || null,
            non_graphical: Boolean(m.isNonGraphical),
          },
          color: m.markerColor || '#EF4444',
          page_number: m.page,
          material_item_code: m.materialItemCode ?? null,
        };
      });

      const response = await fetch(`/api/drawings/${drawingId}/takeoffs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ items, replace: true }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || 'Failed to save takeoffs');
      }
      // Keep local measurement state intact to avoid UI bounce.
      // Mark this exact local snapshot as saved.
      lastSavedTakeoffsRef.current = signatureToSave;
    } catch (err: any) {
      setError(err?.message || 'Failed to save takeoffs');
    } finally {
      const elapsed = Date.now() - savingIndicatorStartedAtRef.current;
      const minVisibleMs = 450;
      const remaining = Math.max(0, minVisibleMs - elapsed);

      window.setTimeout(() => {
        setSavingTakeoffs(false);
      }, remaining);

      saveInFlightRef.current = false;

      const queuedSignature = queuedSaveRef.current;
      queuedSaveRef.current = null;
      if (queuedSignature && queuedSignature !== lastSavedTakeoffsRef.current) {
        void saveTakeoffsToDatabase();
      }
    }
  };

  const createEstimateAndLink = async () => {
    if (!projectId) return;
    try {
      setCreatingEstimate(true);
      setError(null);
      const response = await fetch(`/api/estimates/project/${projectId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          title: (newEstimateTitle || 'New Estimate').trim() || 'New Estimate',
          estimate_date: new Date().toISOString().slice(0, 10),
          install_location: projectLocation || '',
          items: [],
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error || payload?.message || 'Failed to create estimate');
      }
      const created = payload.data as EstimateOption;
      setEstimateOptions((prev) => [created, ...prev]);
      setLinkedEstimateId(Number(created.id));
      setCreateEstimateDialogOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Failed to create estimate');
    } finally {
      setCreatingEstimate(false);
    }
  };

  const toggleEstimateLock = async (estimateId: number, newLockedState: boolean) => {
    try {
      const response = await fetch(`/api/estimates/${estimateId}/lock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ is_locked: newLockedState }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error || 'Failed to toggle lock');
      }
      const updated = payload.data as EstimateOption;
      setEstimateOptions((prev) =>
        prev.map((opt) => (opt.id === estimateId ? { ...opt, is_locked: updated.is_locked } : opt))
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to toggle lock');
    }
  };

  useEffect(() => {
    const pane = viewerPaneRef.current;
    const pdfCanvas = canvasRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    if (!pane) return;

    const nativeWheelHandler = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const pane2 = viewerPaneRef.current;
      if (!pane2 || isRendering) return;
      const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
      // Capture the content fraction under the cursor as focal point
      const rect = pane2.getBoundingClientRect();
      const screenX = event.clientX - rect.left;
      const screenY = event.clientY - rect.top;
      const fx = (pane2.scrollLeft + screenX) / pane2.scrollWidth;
      const fy = (pane2.scrollTop  + screenY) / pane2.scrollHeight;
      pendingFocalRef.current = { fx, fy, screenX, screenY };
      wheelZoomingRef.current = true;
      setScale(prev => {
        const next = Math.min(Math.max(prev * factor, 0.5), 3.0);
        // After render, apply focal scroll (pendingFocalRef will be consumed in renderPage).
        // But also adjust offset so cursor stays at same screen position:
        // pendingFocalRef stores fraction, renderPage restores center; for wheel we want
        // cursor-anchored, so override the focal point to map cursor screen pos correctly.
        // Store cursor screen offset inside the focal ref for renderPage to use.
        requestAnimationFrame(() => { wheelZoomingRef.current = false; });
        return next;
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
  }, [open, pdfUrl, currentPage, isRendering]);

  // Takeoff measurement functions
  const generateId = () => Math.random().toString(36).substr(2, 9);

  const getMousePosition = (event: React.MouseEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height)
    };
  };

  const getCanvasSize = () => {
    const canvas = overlayCanvasRef.current || canvasRef.current;
    return {
      width: Number(canvas?.width || 1),
      height: Number(canvas?.height || 1),
    };
  };

  const normalizePointToPage = (point: Point): Point => {
    const { width, height } = getCanvasSize();
    if (!width || !height) return point;
    return {
      x: Math.max(0, Math.min(1, point.x / width)),
      y: Math.max(0, Math.min(1, point.y / height)),
    };
  };

  const projectPointToCanvas = (point: Point, canvasSize?: { width: number; height: number }): Point => {
    const { width, height } = getCanvasSize();
    const px = Number(point?.x || 0);
    const py = Number(point?.y || 0);

    if (px >= 0 && px <= 1 && py >= 0 && py <= 1) {
      return {
        x: px * width,
        y: py * height,
      };
    }

    if (canvasSize?.width && canvasSize?.height) {
      return {
        x: (px / canvasSize.width) * width,
        y: (py / canvasSize.height) * height,
      };
    }

    return { x: px, y: py };
  };

  const getMeasurementCenterPoint = (measurement: LinearMeasurement | AreaMeasurement | CountMeasurement): Point | null => {
    if (measurement.type === 'count') {
      if (measurement.isNonGraphical) return null;
      return projectPointToCanvas(measurement.point, measurement.canvasSize);
    }

    if (measurement.isNonGraphical) return null;

    if (!measurement.points || measurement.points.length === 0) return null;
    const projected = measurement.points.map((point) => projectPointToCanvas(point));
    const sum = projected.reduce((acc, point) => ({ x: acc.x + point.x, y: acc.y + point.y }), { x: 0, y: 0 });
    return {
      x: sum.x / projected.length,
      y: sum.y / projected.length,
    };
  };

  const calculateDistance = (p1: Point, p2: Point): number => {
    return Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));
  };

  const calculateArea = (points: Point[]): number => {
    if (points.length < 3) return 0;
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      area += points[i].x * points[j].y;
      area -= points[j].x * points[i].y;
    }
    return Math.abs(area) / 2;
  };

  const handleCanvasMouseDown = (event: React.MouseEvent<HTMLCanvasElement>) => {
    // Middle mouse button (button === 1) → pan only, ignore all tool logic
    if (event.button === 1) {
      event.preventDefault();
      const pane = viewerPaneRef.current;
      if (!pane) return;
      setIsPanning(true);
      panStartRef.current = { x: event.clientX, y: event.clientY };
      paneScrollStartRef.current = { left: pane.scrollLeft, top: pane.scrollTop };
      return;
    }
    // Only handle left clicks (button === 0) for tools
    if (event.button !== 0) return;
    // ── Two-point scale calibration ──
    if (calibratingRef.current === 1) {
      const pt = getMousePosition(event);
      calPt1Ref.current = pt;
      setCalPt1(pt);
      calibratingRef.current = 2;
      setCalibrating(2);
      return;
    }
    if (calibratingRef.current === 2) {
      const pt = getMousePosition(event);
      setCalPt2(pt);
      calibratingRef.current = 0;
      setCalibrating(0);
      setCalDistDialogOpen(true);
      return;
    }
    // Click a saved endpoint to re-calibrate that end
    if (scaleCalibrated && savedCalPt1Ref.current && savedCalPt2Ref.current) {
      const click = getMousePosition(event);
      const HIT = 16;
      const _sr = calScale > 0 ? scale / calScale : 1;
      const _sp1 = { x: savedCalPt1Ref.current.x * _sr, y: savedCalPt1Ref.current.y * _sr };
      const _sp2 = { x: savedCalPt2Ref.current.x * _sr, y: savedCalPt2Ref.current.y * _sr };
      const d1 = Math.hypot(click.x - _sp1.x, click.y - _sp1.y);
      const d2 = Math.hypot(click.x - _sp2.x, click.y - _sp2.y);
      if (d1 < HIT || d2 < HIT) {
        if (d1 <= d2) {
          // Replace pt1 — fix pt2 as anchor
          calPt1Ref.current = null;
          setCalPt1(null);
          setCalPt2(null); // will be set after pt1 click
          // Actually: anchor = savedPt2, re-place pt1 first
          calibratingRef.current = 1;
          setCalibrating(1);
        } else {
          // Replace pt2 — fix pt1 as anchor
          const _rsr = calScale > 0 ? scale / calScale : 1;
          const _rpt1 = { x: savedCalPt1Ref.current.x * _rsr, y: savedCalPt1Ref.current.y * _rsr };
          calPt1Ref.current = _rpt1;
          setCalPt1(_rpt1);
          setCalPt2(null);
          calibratingRef.current = 2;
          setCalibrating(2);
        }
        setCalDraft({ feet: '', inches: '' });
        return;
      }
    }
    if (activeTool === 'none') {
      const clickPoint = getMousePosition(event);
      const hitCount = findHitCountMeasurement(clickPoint);
      if (hitCount) {
        setSelectedMeasurementId(hitCount.id);
        setDraggingMeasurementId(hitCount.id);
        return;
      }
      setSelectedMeasurementId(null);
      const pane = viewerPaneRef.current;
      if (!pane) return;
      setIsPanning(true);
      panStartRef.current = { x: event.clientX, y: event.clientY };
      paneScrollStartRef.current = { left: pane.scrollLeft, top: pane.scrollTop };
      return;
    }
    
    const point = getMousePosition(event);
    
    if (activeTool === 'linear') {
      if (currentDrawing.length === 0) {
        setCurrentDrawing([point]);
        setIsDrawing(true);
      } else if (event.detail === 1) {
        setCurrentDrawing(prev => [...prev, point]);
        setIsDrawing(true);
      }
    } else if (activeTool === 'area') {
      if (!isDrawing) {
        setCurrentDrawing([point]);
        setIsDrawing(true);
      } else {
        setCurrentDrawing(prev => [...prev, point]);
      }
    } else if (activeTool === 'count') {
      const labelKey = activeLabel || '';
      const labelCount = measurements.filter(
        (m) => m.type === 'count' && (m as CountMeasurement).label === (labelKey || undefined)
      ).length;
      const newCount: CountMeasurement = {
        id: generateId(),
        type: 'count',
        label: activeLabel || undefined,
        location: activeLocation || undefined,
        point: normalizePointToPage(point),
        value: labelCount + 1,
        page: currentPage,
        markerColor: activeMarkerColor,
        markerShape: activeMarkerShape,
        canvasSize: getCanvasSize(),
        estimate_id: linkedEstimateId,
        materialItemCode: activeMaterialItemCode ?? null,
      };
      setMeasurements(prev => [...prev, newCount]);
    } else if (activeTool === 'annotate') {
      const text = prompt('Enter annotation text:');
      if (text) {
        const newAnnotation: Annotation = {
          id: generateId(),
          type: 'annotation',
          label: activeLabel || undefined,
          point: point,
          text: text,
          page: currentPage
        };
        setMeasurements(prev => [...prev, newAnnotation]);
      }
    } else if (activeTool === 'measure') {
      if (!measurePt1Ref.current) {
        // First click — set start point
        measurePt1Ref.current = point;
        setMeasurePt1(point);
      } else {
        // Second click — commit the measure line
        const pt1 = measurePt1Ref.current;
        const effectiveSF = scaleFactor * (calScale > 0 ? scale / calScale : 1);
        const pixelDist = Math.sqrt(Math.pow(point.x - pt1.x, 2) + Math.pow(point.y - pt1.y, 2));
        const totalInches = effectiveSF > 0 ? pixelDist / effectiveSF : pixelDist;
        // Normalize to fractions so points stay correct across zoom changes
        const normPt1 = normalizePointToPage(pt1);
        const normPt2 = normalizePointToPage(point);
        const newMeasure: MeasureMeasurement = {
          id: generateId(),
          type: 'measure',
          points: [normPt1, normPt2],
          length: totalInches,
          page: currentPage,
          unit: 'in',
        };
        setMeasurements(prev => [...prev, newMeasure]);
        // Reset for next measure line — useEffect on measurements handles re-render
        measurePt1Ref.current = null;
        setMeasurePt1(null);
        measureMouseRef.current = null;
      }
    }
  };

  const handleCanvasMouseMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    // Live rubber-band line while placing calibration pt2
    if (calibratingRef.current === 2 && calPt1Ref.current) {
      const pt = getMousePosition(event);
      calMousePosRef.current = pt;
      renderMeasurements(); // redraws overlay including rubber-band
      return;
    }

    // Measure tool rubber-band
    if (activeTool === 'measure' && measurePt1Ref.current) {
      measureMouseRef.current = getMousePosition(event);
      renderMeasurements();
      return;
    }

    if (draggingMeasurementId) {
      const nextPoint = getMousePosition(event);
      setMeasurements((prev) => prev.map((m) => {
        if (m.id !== draggingMeasurementId || m.type !== 'count') return m;
        return {
          ...(m as CountMeasurement),
          point: normalizePointToPage(nextPoint),
          canvasSize: getCanvasSize(),
        };
      }));
      return;
    }

    if (activeTool === 'none' && isPanning) {
      const pane = viewerPaneRef.current;
      const startPoint = panStartRef.current;
      const startScroll = paneScrollStartRef.current;
      if (!pane || !startPoint || !startScroll) return;

      const deltaX = event.clientX - startPoint.x;
      const deltaY = event.clientY - startPoint.y;
      pane.scrollLeft = startScroll.left - deltaX;
      pane.scrollTop = startScroll.top - deltaY;
      return;
    }

    if (!isDrawing || activeTool === 'none' || activeTool === 'measure') return;
    
    const point = getMousePosition(event);
    
    if (activeTool === 'linear' && currentDrawing.length > 0) {
      drawOverlay([...currentDrawing, point]);
    } else if (activeTool === 'area' && currentDrawing.length > 0) {
      drawOverlay([...currentDrawing, point]);
    }
  };

  const handleCanvasDoubleClick = () => {
    if (activeTool === 'linear' && currentDrawing.length >= 2) {
      const effectiveSF = scaleFactor * (calScale > 0 ? scale / calScale : 1);
      const normalizedPoints = currentDrawing.map((pt) => normalizePointToPage(pt));
      let totalPx = 0;
      for (let i = 1; i < currentDrawing.length; i++) {
        totalPx += calculateDistance(currentDrawing[i - 1], currentDrawing[i]);
      }
      const newMeasurement: LinearMeasurement = {
        id: generateId(),
        type: 'linear',
        label: activeLabel || undefined,
        location: activeLocation || undefined,
        points: normalizedPoints,
        length: effectiveSF > 0 ? totalPx / effectiveSF : totalPx,
        scale: effectiveSF,
        page: currentPage,
        unit: unit,
        estimate_id: linkedEstimateId,
        materialItemCode: activeMaterialItemCode ?? null,
          heightFt: activeHeightFt,
      };
      setMeasurements(prev => [...prev, newMeasurement]);
      setCurrentDrawing([]);
      setIsDrawing(false);
      return;
    }

    if (activeTool === 'area' && currentDrawing.length >= 3) {
      const newMeasurement: AreaMeasurement = {
        id: generateId(),
        type: 'area',
        label: activeLabel || undefined,
        location: activeLocation || undefined,
        points: currentDrawing,
        area: calculateArea(currentDrawing) / Math.pow(scaleFactor * (calScale > 0 ? scale / calScale : 1), 2),
        scale: scaleFactor * (calScale > 0 ? scale / calScale : 1),
        page: currentPage,
        unit: unit,
        estimate_id: linkedEstimateId,
        materialItemCode: activeMaterialItemCode ?? null,
      };
      setMeasurements(prev => [...prev, newMeasurement]);
      setCurrentDrawing([]);
      setIsDrawing(false);
    }
  };

  const handleCanvasMouseUp = () => {
    if (draggingMeasurementId) {
      setDraggingMeasurementId(null);
    }
    if (isPanning) {
      setIsPanning(false);
      panStartRef.current = null;
      paneScrollStartRef.current = null;
    }
  };

  const drawOverlay = (points: Point[]) => {
    const overlay = overlayCanvasRef.current;
    if (!overlay) return;

    const context = overlay.getContext('2d');
    if (!context) return;

    // Clear overlay
    context.clearRect(0, 0, overlay.width, overlay.height);
    
    if (points.length < 2) return;

    context.strokeStyle = '#FF0000';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    
    for (let i = 1; i < points.length; i++) {
      context.lineTo(points[i].x, points[i].y);
    }
    
    if (activeTool === 'area' && points.length > 2) {
      context.closePath();
      context.fillStyle = 'rgba(255, 0, 0, 0.2)';
      context.fill();
    }
    
    context.stroke();
  };

  const renderMeasurements = () => {
    const overlay = overlayCanvasRef.current;
    if (!overlay) return;

    const context = overlay.getContext('2d');
    if (!context) return;

    context.clearRect(0, 0, overlay.width, overlay.height);

    // Draw calibration markers / live rubber-band
    const drawCalDot = (x: number, y: number, label: string) => {
      const r = 9;
      // Outer ring
      context.strokeStyle = '#ffffff';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(x, y, r + 2, 0, Math.PI * 2);
      context.stroke();
      // Filled circle
      context.fillStyle = '#F59E0B';
      context.beginPath();
      context.arc(x, y, r, 0, Math.PI * 2);
      context.fill();
      // Crosshair
      context.strokeStyle = '#fff';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(x - r, y); context.lineTo(x + r, y);
      context.moveTo(x, y - r); context.lineTo(x, y + r);
      context.stroke();
      // Label pill
      context.font = 'bold 12px Arial';
      const tw = context.measureText(label).width;
      const px = 6, py = 4;
      const bx = x + 14, by = y - 10;
      context.fillStyle = '#F59E0B';
      roundRect(context, bx, by - py - 12, tw + px * 2, 20, 4);
      context.fill();
      context.fillStyle = '#fff';
      context.fillText(label, bx + px, by - py - 12 + 14);
    };

    // Helper: rounded rect path
    function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }

    if (calPt1) {
      // Draw rubber-band line from pt1 to current mouse
      const mousePos = calMousePosRef.current;
      const endPt = calPt2 || mousePos;
      if (endPt) {
        context.save();
        context.strokeStyle = '#F59E0B';
        context.lineWidth = 2;
        context.setLineDash([8, 5]);
        context.globalAlpha = 0.85;
        context.beginPath();
        context.moveTo(calPt1.x, calPt1.y);
        context.lineTo(endPt.x, endPt.y);
        context.stroke();
        context.restore();
      }
      drawCalDot(calPt1.x, calPt1.y, 'Start');
    }
    if (calPt2) {
      // Show pixel distance next to end dot
      const px1 = calPt1Ref.current;
      const distLabel = px1
        ? `${Math.round(Math.sqrt(Math.pow(calPt2.x - px1.x, 2) + Math.pow(calPt2.y - px1.y, 2)))} px`
        : 'End';
      drawCalDot(calPt2.x, calPt2.y, distLabel);
    }

    // Always draw the saved (committed) calibration line
    if (!calPt1 && !calPt2 && savedCalPt1 && savedCalPt2) {
      // Scale saved points to current zoom (they were saved at calScale)
      const sr = calScale > 0 ? scale / calScale : 1;
      const sp1 = { x: savedCalPt1.x * sr, y: savedCalPt1.y * sr };
      const sp2 = { x: savedCalPt2.x * sr, y: savedCalPt2.y * sr };
      // Line
      context.save();
      context.strokeStyle = '#10B981';
      context.lineWidth = 2;
      context.setLineDash([8, 5]);
      context.globalAlpha = 0.75;
      context.beginPath();
      context.moveTo(sp1.x, sp1.y);
      context.lineTo(sp2.x, sp2.y);
      context.stroke();
      context.restore();
      // Mid label
      const mx = (sp1.x + sp2.x) / 2;
      const my = (sp1.y + sp2.y) / 2;
      const effectiveSF = scaleFactor * sr;
      const scaleLabel = calRealDist > 0
        ? `\u2713 Line = ${fmtFtIn(calRealDist)} — click dot to recalibrate`
        : `Scale set — click dot to recalibrate`;
      context.font = 'bold 11px Arial';
      const tw2 = context.measureText(scaleLabel).width;
      context.fillStyle = 'rgba(16,185,129,0.85)';
      context.beginPath();
      if (context.roundRect) {
        context.roundRect(mx - tw2/2 - 6, my - 17, tw2 + 12, 19, 4);
      } else {
        context.rect(mx - tw2/2 - 6, my - 17, tw2 + 12, 19);
      }
      context.fill();
      context.fillStyle = '#fff';
      context.fillText(scaleLabel, mx - tw2/2, my - 3);
      // Endpoint dots
      const drawSavedDot = (x: number, y: number) => {
        context.strokeStyle = '#fff'; context.lineWidth = 2.5;
        context.beginPath(); context.arc(x, y, 11, 0, Math.PI * 2); context.stroke();
        context.fillStyle = '#10B981';
        context.beginPath(); context.arc(x, y, 9, 0, Math.PI * 2); context.fill();
        context.strokeStyle = '#fff'; context.lineWidth = 1.5;
        context.beginPath();
        context.moveTo(x-9,y); context.lineTo(x+9,y);
        context.moveTo(x,y-9); context.lineTo(x,y+9);
        context.stroke();
      };
      drawSavedDot(sp1.x, sp1.y);
      drawSavedDot(sp2.x, sp2.y);
    }

    // In-progress measure rubber-band
    if (measurePt1Ref.current && measureMouseRef.current) {
      const mp1 = measurePt1Ref.current;
      const mp2 = measureMouseRef.current;
      context.save();
      context.strokeStyle = '#EA580C';
      context.lineWidth = 1.5;
      context.setLineDash([6, 4]);
      context.globalAlpha = 0.75;
      context.beginPath();
      context.moveTo(mp1.x, mp1.y);
      context.lineTo(mp2.x, mp2.y);
      context.stroke();
      // Live distance label
      const effectiveSFRB = scaleFactor * (calScale > 0 ? scale / calScale : 1);
      const pixD = Math.sqrt(Math.pow(mp2.x-mp1.x,2)+Math.pow(mp2.y-mp1.y,2));
      const totalInRB = effectiveSFRB > 0 ? pixD / effectiveSFRB : pixD;
      const ftRB = Math.floor(totalInRB / 12);
      const inRB = totalInRB % 12;
      const liveLabel = ftRB > 0 ? `${ftRB}'-${inRB.toFixed(1)}"` : `${inRB.toFixed(1)}"` ;
      context.font = 'bold 11px Arial';
      const tlw = context.measureText(liveLabel).width;
      const lx = (mp1.x + mp2.x) / 2;
      const ly = (mp1.y + mp2.y) / 2;
      context.fillStyle = 'rgba(234,88,12,0.85)';
      context.beginPath();
      if (context.roundRect) {
        context.roundRect(lx - tlw/2 - 4, ly - 16, tlw + 8, 17, 3);
      } else {
        context.rect(lx - tlw/2 - 4, ly - 16, tlw + 8, 17);
      }
      context.fill();
      context.fillStyle = '#fff';
      context.globalAlpha = 1;
      context.fillText(liveLabel, lx - tlw/2, ly - 3);
      context.restore();
    }

    measurements.forEach(measurement => {
      if (measurement.page !== currentPage) return;

      if (measurement.type === 'linear') {
        const linear = measurement as LinearMeasurement;
        if (linear.isNonGraphical || linear.points.length < 2) return;
        context.strokeStyle = '#2563EB';
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(linear.points[0].x, linear.points[0].y);
        context.lineTo(linear.points[1].x, linear.points[1].y);
        context.stroke();

        // Draw measurement text
        const midX = (linear.points[0].x + linear.points[1].x) / 2;
        const midY = (linear.points[0].y + linear.points[1].y) / 2;
        const linearText = linear.label
          ? `${linear.label}: ${linear.length.toFixed(2)} ${linear.unit}`
          : `${linear.length.toFixed(2)} ${linear.unit}`;
        context.fillStyle = '#2563EB';
        context.font = 'bold 12px Arial';
        context.fillText(linearText, midX, midY - 4);
      } else if (measurement.type === 'area') {
        const area = measurement as AreaMeasurement;
        if (area.isNonGraphical || area.points.length < 3) return;
        context.strokeStyle = '#16A34A';
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(area.points[0].x, area.points[0].y);
        
        for (let i = 1; i < area.points.length; i++) {
          context.lineTo(area.points[i].x, area.points[i].y);
        }
        context.closePath();
        context.fillStyle = 'rgba(22, 163, 74, 0.15)';
        context.fill();
        context.stroke();

        // Draw area text
        const centerX = area.points.reduce((sum, p) => sum + p.x, 0) / area.points.length;
        const centerY = area.points.reduce((sum, p) => sum + p.y, 0) / area.points.length;
        const areaText = area.label
          ? `${area.label}: ${area.area.toFixed(2)} ${area.unit}²`
          : `${area.area.toFixed(2)} ${area.unit}²`;
        context.fillStyle = '#16A34A';
        context.font = 'bold 12px Arial';
        context.fillText(areaText, centerX, centerY);
      } else if (measurement.type === 'measure') {
        const mm = measurement as MeasureMeasurement;
        // Project normalized (0-1) points to current canvas coordinates
        const p1 = projectPointToCanvas(mm.points[0]);
        const p2 = projectPointToCanvas(mm.points[1]);
        // Line
        context.save();
        context.strokeStyle = '#EA580C';
        context.lineWidth = 2;
        context.setLineDash([6, 4]);
        context.beginPath();
        context.moveTo(p1.x, p1.y);
        context.lineTo(p2.x, p2.y);
        context.stroke();
        context.setLineDash([]);
        // End dots
        [p1, p2].forEach(p => {
          context.beginPath();
          context.arc(p.x, p.y, 4, 0, Math.PI * 2);
          context.fillStyle = '#EA580C';
          context.fill();
          context.strokeStyle = '#fff';
          context.lineWidth = 1.5;
          context.stroke();
        });
        // Label: use stored inches (zoom-invariant)
        const totalIn = mm.length;
        const ftPart = Math.floor(totalIn / 12);
        const inPart = totalIn % 12;
        const measureLabel = ftPart > 0
          ? `${ftPart}'-${inPart.toFixed(2)}"`
          : `${inPart.toFixed(2)}"`;
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        context.font = 'bold 12px Arial';
        const tw = context.measureText(measureLabel).width;
        context.fillStyle = 'rgba(234,88,12,0.9)';
        context.beginPath();
        if (context.roundRect) {
          context.roundRect(mx - tw/2 - 5, my - 17, tw + 10, 18, 3);
        } else {
          context.rect(mx - tw/2 - 5, my - 17, tw + 10, 18);
        }
        context.fill();
        context.fillStyle = '#fff';
        context.fillText(measureLabel, mx - tw/2, my - 4);
        context.restore();
      } else if (measurement.type === 'annotation') {
        const annotation = measurement as Annotation;
        context.fillStyle = '#FF00FF';
        context.font = '12px Arial';
        context.fillText(annotation.text, annotation.point.x, annotation.point.y);
        
        // Draw marker
        context.beginPath();
        context.arc(annotation.point.x, annotation.point.y, 3, 0, 2 * Math.PI);
        context.fill();
      } else if (measurement.type === 'count') {
        const count = measurement as CountMeasurement;
        if (count.isNonGraphical) return;
        const renderedPoint = projectPointToCanvas(count.point, count.canvasSize);
        const cx = renderedPoint.x;
        const cy = renderedPoint.y;
        const r = 10;
        const color = count.markerColor || '#EF4444';
        const shape = count.markerShape || 'circle';

        context.fillStyle = color;
        context.strokeStyle = '#FFFFFF';
        context.lineWidth = 1.5;
        context.beginPath();

        if (shape === 'circle') {
          context.arc(cx, cy, r, 0, 2 * Math.PI);
        } else if (shape === 'square') {
          context.rect(cx - r, cy - r, r * 2, r * 2);
        } else if (shape === 'diamond') {
          context.moveTo(cx, cy - r);
          context.lineTo(cx + r, cy);
          context.lineTo(cx, cy + r);
          context.lineTo(cx - r, cy);
          context.closePath();
        } else if (shape === 'triangle') {
          context.moveTo(cx, cy - r);
          context.lineTo(cx + r * 0.9, cy + r * 0.75);
          context.lineTo(cx - r * 0.9, cy + r * 0.75);
          context.closePath();
        } else if (shape === 'star') {
          const outerR = r;
          const innerR = r * 0.45;
          const points5 = 5;
          for (let i = 0; i < points5 * 2; i++) {
            const angle = (i * Math.PI) / points5 - Math.PI / 2;
            const rad = i % 2 === 0 ? outerR : innerR;
            if (i === 0) context.moveTo(cx + rad * Math.cos(angle), cy + rad * Math.sin(angle));
            else context.lineTo(cx + rad * Math.cos(angle), cy + rad * Math.sin(angle));
          }
          context.closePath();
        }

        context.fill();
        context.stroke();

        context.fillStyle = '#FFFFFF';
        context.font = 'bold 11px Arial';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(String(count.value), cx, cy);
        context.textAlign = 'start';
        context.textBaseline = 'alphabetic';

      }
    });
  };

  const handleClose = async () => {
    // Flush any pending autosave before closing
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const currentSignature = getSavableMeasurementsSignature(measurements);
    if (drawingId && currentSignature !== lastSavedTakeoffsRef.current) {
      try { await saveTakeoffsToDatabase(); } catch (_) { /* non-fatal */ }
    }
    // Clean up PDF document before closing
    if (pdf) {
      pdf.destroy();
      setPdf(null);
    }
    setCurrentPage(1);
    setTotalPages(0);
    setScale(0.5);
    setError(null);
    setLoading(false);
    setIsRendering(false);
    hasInitialCenteredRef.current = false; // re-center on next open
    // Reset calibration so it reloads fresh on next open
    setScaleCalibrated(false);
    setPresetScaleKey('');
    setScaleFactor(1);
    setCalScale(0.5);
    setCalRealDist(0);
    setSavedCalPt1(null); savedCalPt1Ref.current = null;
    setSavedCalPt2(null); savedCalPt2Ref.current = null;
    if (onClose) onClose();
  };

  const handleDownloadPdf = async () => {
    if (!pdfUrl) return;

    setDownloadingPdf(true);
    setError(null);

    try {
      const token = localStorage.getItem('token') || localStorage.getItem('authToken');
      if (!token) {
        setError('Please log in to download PDF files');
        return;
      }

      const response = await fetch(pdfUrl, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        setError(`Failed to download PDF: ${response.status} ${response.statusText}`);
        return;
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeName = (fileName || sheetNumberProp || 'drawing').replace(/[<>:\"/\\|?*\x00-\x1F]/g, '_').trim() || 'drawing';
      link.href = objectUrl;
      link.download = safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      console.error('Error downloading PDF:', err);
      setError(err instanceof Error ? err.message : 'Failed to download PDF document');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const currentEstimate = estimateOptions.find((opt) => Number(opt.id) === linkedEstimateId) || null;

  // Format total inches as feet-inches string, e.g. 14.5 -> "1'-2.5\""
  const fmtFtIn = (totalIn: number): string => {
    const ft = Math.floor(totalIn / 12);
    const inches = totalIn % 12;
    return ft > 0 ? `${ft}'-${inches % 1 === 0 ? inches.toFixed(0) : inches.toFixed(2)}"` : `${inches % 1 === 0 ? inches.toFixed(0) : inches.toFixed(2)}"`;
  };

  // ── Standard drawing scale presets ──
  // pdf.js renders at 72 px / paper-inch at scale=1, so:
  //   pixels per real inch = 72 * currentScale * (numeratorIn / (denominatorFt * 12))
  const SCALE_PRESETS: { key: string; label: string; numIn: number; denFt: number }[] = [
    // Architectural
    { key: 'arch_3=1',    label: '3" = 1\'',     numIn: 3,    denFt: 1  },
    { key: 'arch_1.5=1',  label: '1½" = 1\'',    numIn: 1.5,  denFt: 1  },
    { key: 'arch_1=1',    label: '1" = 1\'',      numIn: 1,    denFt: 1  },
    { key: 'arch_3/4=1',  label: '¾" = 1\'',      numIn: 0.75, denFt: 1  },
    { key: 'arch_1/2=1',  label: '½" = 1\'',      numIn: 0.5,  denFt: 1  },
    { key: 'arch_3/8=1',  label: '⅜" = 1\'',      numIn: 0.375,denFt: 1  },
    { key: 'arch_1/4=1',  label: '¼" = 1\'',      numIn: 0.25, denFt: 1  },
    { key: 'arch_3/16=1', label: '³⁄₁₆" = 1\'',  numIn: 0.1875,denFt: 1 },
    { key: 'arch_1/8=1',  label: '⅛" = 1\'',      numIn: 0.125,denFt: 1  },
    { key: 'arch_3/32=1', label: '³⁄₃₂" = 1\'',  numIn: 0.09375,denFt:1 },
    { key: 'arch_1/16=1', label: '¹⁄₁₆" = 1\'',  numIn: 0.0625,denFt: 1 },
    // Engineering
    { key: 'eng_1=10',    label: '1" = 10\'',     numIn: 1,    denFt: 10 },
    { key: 'eng_1=20',    label: '1" = 20\'',     numIn: 1,    denFt: 20 },
    { key: 'eng_1=30',    label: '1" = 30\'',     numIn: 1,    denFt: 30 },
    { key: 'eng_1=40',    label: '1" = 40\'',     numIn: 1,    denFt: 40 },
    { key: 'eng_1=50',    label: '1" = 50\'',     numIn: 1,    denFt: 50 },
    { key: 'eng_1=60',    label: '1" = 60\'',     numIn: 1,    denFt: 60 },
    { key: 'eng_1=100',   label: '1" = 100\'',    numIn: 1,    denFt: 100},
    // Civil
    { key: 'civ_1=200',   label: '1" = 200\'',    numIn: 1,    denFt: 200},
    { key: 'civ_1=500',   label: '1" = 500\'',    numIn: 1,    denFt: 500},
  ];

  const handleApplyPresetScale = (key: string) => {
    const preset = SCALE_PRESETS.find(p => p.key === key);
    if (!preset) { setPresetScaleKey(''); return; }
    // pixels per real inch = 72 * currentScale * numIn / (denFt * 12)
    const sf = (72 * scale * preset.numIn) / (preset.denFt * 12);
    const realDistIn = preset.denFt * 12; // 1 foot (in inches) per the "denominator" feet
    setScaleFactor(sf);
    setCalScale(scale);
    setCalRealDist(realDistIn);
    setUnit('in');
    setScaleCalibrated(true);
    setPresetScaleKey(key);
    // Clear any manual calibration line
    setSavedCalPt1(null); savedCalPt1Ref.current = null;
    setSavedCalPt2(null); savedCalPt2Ref.current = null;
    // Persist to backend
    if (drawingId) {
      fetch(`/api/drawings/${drawingId}/calibration`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          page_number: currentPage,
          numerator: preset.numIn,
          denominator: preset.denFt,
          pixel_length: sf,
          unit: 'in',
          cal_meta: { cal_scale: scale, preset_key: key, preset_label: preset.label, real_dist_inches: realDistIn },
        }),
      }).catch(err => console.error('Failed to save preset calibration:', err));
    }
  };

  const handleSaveCalibration = () => {
    const totalInches = (parseFloat(calDraft.feet) || 0) * 12 + (parseFloat(calDraft.inches) || 0);
    const pt1 = calPt1Ref.current;
    if (pt1 && calPt2 && totalInches > 0) {
      const pixelDist = Math.sqrt(
        Math.pow(calPt2.x - pt1.x, 2) + Math.pow(calPt2.y - pt1.y, 2)
      );
      const sf = pixelDist / totalInches;
      setScaleFactor(sf);
      setCalScale(scale);
      setCalRealDist(totalInches);
      setUnit('in');
      setScaleCalibrated(true);
      setPresetScaleKey('');
      setSavedCalPt1(pt1); savedCalPt1Ref.current = pt1;
      setSavedCalPt2(calPt2); savedCalPt2Ref.current = calPt2;

      // Persist to backend
      if (drawingId) {
        fetch(`/api/drawings/${drawingId}/calibration`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            page_number: currentPage,
            numerator: 1,
            denominator: totalInches,
            pixel_length: sf,
            unit: 'in',
            cal_meta: {
              cal_scale: scale,
              pt1,
              pt2: calPt2,
              real_dist_inches: totalInches,
            },
          }),
        }).catch(() => { /* non-fatal */ });
      }
    }
    setCalDistDialogOpen(false);
    setCalPt1(null);
    calPt1Ref.current = null;
    setCalPt2(null);
  };
  const currentEstimateLabel = currentEstimate
    ? getEstimateDisplayLabel(currentEstimate)
    : (loadingEstimates ? 'Loading estimate…' : 'No estimate linked');

  const licenseLabel = licenseState.status === 'licensed'
    ? 'Licensed'
    : (licenseState.status === 'trial'
      ? `Trial (${licenseState.trialDaysLeft}d)`
      : 'Expired');

  const handleValidateLicense = async () => {
    setLicenseSaving(true);
    try {
      const next = await activateLicenseKey(licenseInput);
      setLicenseState(next);
      setLicenseNotice(next.message);
    } finally {
      setLicenseSaving(false);
    }
  };

  if (!open) return null;

  return (
    <>
    <Modal
      open={open}
      onClose={handleClose}
      aria-labelledby="pdf-viewer-modal"
      sx={{ 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center',
        p: 2
      }}
    >
      <Paper sx={{ 
        width: '95vw', 
        height: '95vh', 
        display: 'flex', 
        flexDirection: 'column',
        overflow: 'hidden'
      }}>
        {/* ── Unified compact toolbar ── */}
        <Box sx={{
          display: 'flex', alignItems: 'center', gap: 0.25,
          px: 0.75, py: 0,
          backgroundColor: '#1C2526',
          borderBottom: '1px solid rgba(212,191,145,0.18)',
          minHeight: 34, height: 34,
          flexShrink: 0,
          overflow: 'hidden',
        }}>
          {/* ── Group 1: Drawing nav ── */}
          {totalDrawings !== undefined && totalDrawings > 1 && (
            <>
              <Tooltip title="Previous drawing">
                <span><IconButton size="small" onClick={onPrevDrawing} disabled={(drawingIndex ?? 0) === 0}
                  sx={{ color: '#D4BF91', p: '3px', '&:disabled': { color: 'rgba(212,191,145,0.3)' } }}>
                  <PrevIcon fontSize="small" />
                </IconButton></span>
              </Tooltip>
              <Typography variant="caption" sx={{ color: 'rgba(212,191,145,0.6)', px: 0.25, whiteSpace: 'nowrap', fontSize: 10 }}>
                {(drawingIndex ?? 0) + 1}/{totalDrawings}
              </Typography>
              <Tooltip title="Next drawing">
                <span><IconButton size="small" onClick={onNextDrawing} disabled={(drawingIndex ?? 0) >= (totalDrawings ?? 1) - 1}
                  sx={{ color: '#D4BF91', p: '3px', '&:disabled': { color: 'rgba(212,191,145,0.3)' } }}>
                  <NextIcon fontSize="small" />
                </IconButton></span>
              </Tooltip>
              <Box sx={{ width: '1px', height: 16, bgcolor: 'rgba(212,191,145,0.25)', mx: 0.4 }} />
            </>
          )}

          {/* ── Drawing title ── */}
          {editingInfo ? (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.35 }}>
              <input value={editSheetNumber} onChange={e => setEditSheetNumber(e.target.value.toUpperCase())} placeholder="Sheet #"
                style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid #D4BF91', borderRadius: 3, padding: '1px 5px', fontSize: 11, fontWeight: 700, width: 66, outline: 'none' }}
                onKeyDown={e => { if (e.key === 'Escape') setEditingInfo(false); }} />
              <input value={editSheetTitle} onChange={e => setEditSheetTitle(e.target.value)} placeholder="Title"
                style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid #D4BF91', borderRadius: 3, padding: '1px 5px', fontSize: 11, width: 180, outline: 'none' }}
                onKeyDown={async e => {
                  if (e.key === 'Enter') { setSavingInfo(true); try { await onSaveDrawingInfo?.(editSheetNumber, editSheetTitle); } finally { setSavingInfo(false); setEditingInfo(false); } }
                  if (e.key === 'Escape') setEditingInfo(false);
                }} />
              <IconButton size="small" disabled={savingInfo || !editSheetNumber.trim() || !editSheetTitle.trim()}
                onClick={async () => { setSavingInfo(true); try { await onSaveDrawingInfo?.(editSheetNumber, editSheetTitle); } finally { setSavingInfo(false); setEditingInfo(false); } }}
                sx={{ color: '#81c784', p: '3px' }}>
                {savingInfo ? <CircularProgress size={11} /> : <span style={{ fontSize: 12 }}>✓</span>}
              </IconButton>
              <IconButton size="small" onClick={() => setEditingInfo(false)} sx={{ color: '#D4BF91', p: '3px' }}>
                <span style={{ fontSize: 12 }}>✕</span>
              </IconButton>
            </Box>
          ) : (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, minWidth: 0, maxWidth: 320 }}>
              <Typography variant="body2" sx={{ color: '#D4BF91', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 11.5 }}>
                {editSheetNumber ? `${editSheetNumber} – ${editSheetTitle || '(no title)'}` : (fileName || 'Drawing Viewer')}
              </Typography>
              {onSaveDrawingInfo && (
                <Tooltip title="Edit title">
                  <IconButton size="small" onClick={() => setEditingInfo(true)} sx={{ color: 'rgba(212,191,145,0.4)', p: '3px', '&:hover': { color: '#D4BF91' } }}>
                    <span style={{ fontSize: 11 }}>✏️</span>
                  </IconButton>
                </Tooltip>
              )}
            </Box>
          )}

          <Box sx={{ flex: 1 }} />

          {/* ── Group 2: Page nav ── */}
          <Tooltip title="Previous page">
            <span><IconButton size="small" onClick={handlePrevPage} disabled={currentPage <= 1}
              sx={{ color: '#D4BF91', p: '3px', '&:disabled': { color: 'rgba(212,191,145,0.3)' } }}>
              <PrevIcon fontSize="small" />
            </IconButton></span>
          </Tooltip>
          <Tooltip title="Next page">
            <span><IconButton size="small" onClick={handleNextPage} disabled={currentPage >= totalPages}
              sx={{ color: '#D4BF91', p: '3px', '&:disabled': { color: 'rgba(212,191,145,0.3)' } }}>
              <NextIcon fontSize="small" />
            </IconButton></span>
          </Tooltip>

          <Box sx={{ width: '1px', height: 18, bgcolor: 'rgba(212,191,145,0.2)', mx: 0.5 }} />

          {/* ── Group 3: Zoom ── */}
          <Tooltip title="Zoom out">
            <span><IconButton size="small" onClick={handleZoomOut} disabled={scale <= 0.01}
              sx={{ color: '#D4BF91', p: '4px', '&:disabled': { color: 'rgba(212,191,145,0.3)' } }}>
              <ZoomOutIcon fontSize="small" />
            </IconButton></span>
          </Tooltip>
          <Typography variant="caption" sx={{ color: '#D4BF91', minWidth: 34, textAlign: 'center', fontSize: 11 }}>
            {Math.round(scale * 100)}%
          </Typography>
          <Tooltip title="Zoom in">
            <span><IconButton size="small" onClick={handleZoomIn} disabled={scale >= 3.0}
              sx={{ color: '#D4BF91', p: '4px', '&:disabled': { color: 'rgba(212,191,145,0.3)' } }}>
              <ZoomInIcon fontSize="small" />
            </IconButton></span>
          </Tooltip>
          <Tooltip title="Fit page">
            <IconButton size="small" onClick={handleFitPage} sx={{ color: '#D4BF91', p: '3px', '&:hover': { bgcolor: 'rgba(212,191,145,0.1)' } }}>
              <FitPageIcon fontSize="small" />
            </IconButton>
          </Tooltip>

          <Tooltip title="Download PDF">
            <span>
              <IconButton
                size="small"
                onClick={handleDownloadPdf}
                disabled={downloadingPdf || !pdfUrl}
                sx={{ color: '#D4BF91', p: '3px', '&:disabled': { color: 'rgba(212,191,145,0.3)' } }}
              >
                {downloadingPdf ? <CircularProgress size={12} sx={{ color: '#D4BF91' }} /> : <DownloadIcon fontSize="small" />}
              </IconButton>
            </span>
          </Tooltip>

          <Box sx={{ width: '1px', height: 18, bgcolor: 'rgba(212,191,145,0.2)', mx: 0.5 }} />

          {/* ── Group 4: Tools ── */}
          {([
            { tool: 'none', icon: <PanIcon fontSize="small" />, title: 'Pan', onClick: () => setActiveTool('none') },
            { tool: 'linear', icon: <RulerIcon fontSize="small" />, title: 'Linear', onClick: () => openTakeoffDialog('linear') },
            { tool: 'area', icon: <AreaIcon fontSize="small" />, title: 'Area', onClick: () => openTakeoffDialog('area') },
            { tool: 'count', icon: <CountIcon fontSize="small" />, title: 'Count', onClick: () => openTakeoffDialog('count') },
            { tool: 'annotate', icon: <AnnotateIcon fontSize="small" />, title: 'Annotate', onClick: () => setActiveTool(activeTool === 'annotate' ? 'none' : 'annotate') },
            { tool: 'measure', icon: <StraightenIcon fontSize="small" />, title: 'Measure', onClick: () => { if (activeTool === 'measure') { measurePt1Ref.current = null; setMeasurePt1(null); measureMouseRef.current = null; setActiveTool('none'); } else setActiveTool('measure'); } },
          ] as const).map(({ tool, icon, title, onClick }) => (
            <Tooltip key={tool} title={title}>
              <IconButton size="small" onClick={onClick} sx={{
                p: '3px', borderRadius: 1,
                color: activeTool === tool ? '#fff' : '#D4BF91',
                bgcolor: activeTool === tool ? (tool === 'measure' ? 'rgba(234,88,12,0.4)' : 'rgba(212,191,145,0.25)') : 'transparent',
                '&:hover': { bgcolor: 'rgba(212,191,145,0.15)' },
              }}>
                {icon}
              </IconButton>
            </Tooltip>
          ))}

          {/* Active label chip + stop button */}
          {activeTool !== 'none' && (
            <>
              <Box sx={{ width: '1px', height: 18, bgcolor: 'rgba(212,191,145,0.2)', mx: 0.5 }} />
              {activeTool !== 'annotate' && activeTool !== 'measure' && activeLabel && (
                <>
                  <Chip label={activeLabel} size="small"
                    onDelete={() => { setActiveLabel(''); setActiveLocation(''); }}
                    sx={{ color: '#FFF', bgcolor: 'rgba(212,191,145,0.2)', border: '1px solid rgba(212,191,145,0.4)', height: 18, fontSize: 10, '& .MuiChip-deleteIcon': { fontSize: 12 } }} />
                  <Tooltip title="Change item">
                    <IconButton size="small" onClick={() => openTakeoffDialog(activeTool)} sx={{ color: '#D4BF91', p: '3px' }}>
                      <AddIcon sx={{ fontSize: 12 }} />
                    </IconButton>
                  </Tooltip>
                </>
              )}
              <Tooltip title="Stop takeoff / deactivate tool">
                <IconButton size="small" onClick={() => {
                  measurePt1Ref.current = null; setMeasurePt1(null); measureMouseRef.current = null;
                  setActiveTool('none'); setActiveLabel(''); setActiveLocation('');
                }} sx={{ color: '#f87171', p: '3px', border: '1px solid rgba(248,113,113,0.4)', borderRadius: 1, '&:hover': { bgcolor: 'rgba(248,113,113,0.15)' } }}>
                  <CloseIcon sx={{ fontSize: 12 }} />
                </IconButton>
              </Tooltip>
            </>
          )}

          {savingTakeoffs && <Typography variant="caption" sx={{ color: '#D4BF91', ml: 0.5, fontSize: 11 }}>Saving…</Typography>}

          <Box sx={{ width: '1px', height: 18, bgcolor: 'rgba(212,191,145,0.2)', mx: 0.5 }} />
          <Tooltip title="License">
            <IconButton
              size="small"
              onClick={() => {
                const next = getLicenseState();
                setLicenseState(next);
                setLicenseInput(next.key || '');
                setLicenseNotice(null);
                setLicenseDialogOpen(true);
              }}
              sx={{ color: '#D4BF91', p: '3px', '&:hover': { bgcolor: 'rgba(212,191,145,0.1)' } }}
            >
              <VpnKeyIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="About USISPDF">
            <IconButton
              size="small"
              onClick={() => setAboutDialogOpen(true)}
              sx={{ color: '#D4BF91', p: '3px', '&:hover': { bgcolor: 'rgba(212,191,145,0.1)' } }}
            >
              <InfoOutlinedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <IconButton size="small" onClick={handleClose} sx={{ color: '#D4BF91', p: '3px', '&:hover': { bgcolor: 'rgba(212,191,145,0.1)' } }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Box>

        {/* PDF Content with Left Panel */}
        <Box sx={{ 
          flex: 1, 
          minHeight: 0,
          overflow: 'auto', 
          backgroundColor: '#F1F5F9',
          display: 'flex',
          justifyContent: 'flex-start',
          alignItems: 'flex-start',
          p: 1.5,
          gap: 1.5,
        }}>
          {/* Left Measurements Panel */}
          {!loading && !error && (
            <Paper variant="outlined" sx={{
              width: leftPanelWidth,
              p: 1.5,
              backgroundColor: '#FFFFFF',
              borderColor: '#E2E8F0',
              borderRadius: 2,
              overflow: 'auto',
              flexShrink: 0,
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              position: 'relative',
            }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0F172A', fontSize: 12.5, letterSpacing: '-0.01em' }}>
                  Takeoffs
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={(e) => setFilterMenuAnchorEl(e.currentTarget)}
                  sx={{ fontSize: 11, py: 0.25, borderColor: '#CBD5E1', color: '#475569', '&:hover': { borderColor: '#94A3B8', bgcolor: '#F8FAFC' } }}
                >
                  Filter & Sort ▼
                </Button>
              </Box>

              {!linkedEstimateId && (
                <Typography variant="caption" sx={{ display: 'block', color: '#DC2626', bgcolor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 1, px: 1, py: 0.5, mb: 1 }}>
                  Create an estimate to start linking takeoffs.
                </Typography>
              )}

              <Box sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                <Menu
                  anchorEl={filterMenuAnchorEl}
                  open={Boolean(filterMenuAnchorEl)}
                  onClose={() => setFilterMenuAnchorEl(null)}
                  PaperProps={{ sx: { minWidth: 320, maxHeight: 520 } }}
                >
                  <MenuItem disabled dense>
                    <ListItemText primary="Sort" primaryTypographyProps={{ fontWeight: 700 }} />
                  </MenuItem>
                  <MenuItem onClick={() => setSortRules([{ field: 'label', direction: 'asc' }, { field: 'type', direction: 'asc' }])}>
                    <ListItemText primary="Sort A to Z (Item label)" />
                  </MenuItem>
                  <MenuItem onClick={() => setSortRules([{ field: 'label', direction: 'desc' }, { field: 'type', direction: 'asc' }])}>
                    <ListItemText primary="Sort Z to A (Item label)" />
                  </MenuItem>
                  <MenuItem onClick={() => setSortRules([{ field: 'type', direction: 'asc' }, { field: 'label', direction: 'asc' }])}>
                    <ListItemText primary="Sort by Type" />
                  </MenuItem>
                  <MenuItem onClick={() => setSortRules([{ field: 'estimate', direction: 'asc' }, { field: 'label', direction: 'asc' }])}>
                    <ListItemText primary="Sort by Estimate" />
                  </MenuItem>
                  <Divider />
                  <MenuItem disabled dense>
                    <ListItemText primary="Filter by Estimate" primaryTypographyProps={{ fontWeight: 700 }} />
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      setVisibleEstimateIds(estimateOptions.map((opt) => Number(opt.id)));
                      setShowUnassignedTakeoffs(true);
                    }}
                  >
                    <Checkbox checked={visibleEstimateIds.length === estimateOptions.length && showUnassignedTakeoffs} />
                    <ListItemText primary="(Select All)" />
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      setVisibleEstimateIds([]);
                      setShowUnassignedTakeoffs(false);
                    }}
                  >
                    <Checkbox checked={visibleEstimateIds.length === 0 && !showUnassignedTakeoffs} />
                    <ListItemText primary="(Clear All)" />
                  </MenuItem>
                  <MenuItem onClick={() => setShowUnassignedTakeoffs((prev) => !prev)}>
                    <Checkbox checked={showUnassignedTakeoffs} />
                    <ListItemText primary="Unassigned" />
                  </MenuItem>
                  {estimateOptions.map((opt) => {
                    const id = Number(opt.id);
                    const checked = visibleEstimateIds.includes(id);
                    return (
                      <MenuItem
                        key={`estimate-filter-menu-${id}`}
                        onClick={() => {
                          setVisibleEstimateIds((prev) => (
                            prev.includes(id)
                              ? prev.filter((existing) => existing !== id)
                              : [...prev, id]
                          ));
                        }}
                      >
                        <Checkbox checked={checked} />
                        <ListItemText primary={getEstimateDisplayLabel(opt)} />
                      </MenuItem>
                    );
                  })}
                </Menu>
                <Typography variant="caption" sx={{ color: '#94A3B8', ml: 'auto', whiteSpace: 'nowrap' }}>
                  {visibleEstimateIds.length + (showUnassignedTakeoffs ? 1 : 0)} active
                </Typography>
              </Box>

              <Box sx={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
                {(() => {
                  const pageUnfilteredItems = measurements
                    .filter((m) => m.page === currentPage && m.type !== 'annotation');

                  const pageItems = measurements
                    .filter((m) => m.page === currentPage && m.type !== 'annotation' && m.type !== 'measure')
                    .filter((m) => {
                      const rawEstimateId = (m as any).estimate_id;
                      const estimateId = rawEstimateId == null ? null : Number(rawEstimateId);
                      if (estimateId == null) return showUnassignedTakeoffs;
                      return visibleEstimateIds.includes(estimateId);
                    })
                    .slice()
                    .sort((a, b) => {
                      for (const rule of sortRules) {
                        const aVal = getMeasurementSortValue(a, rule.field);
                        const bVal = getMeasurementSortValue(b, rule.field);

                        let cmp = 0;
                        if (typeof aVal === 'number' && typeof bVal === 'number') {
                          cmp = aVal - bVal;
                        } else {
                          cmp = String(aVal).localeCompare(String(bVal));
                        }

                        if (cmp !== 0) {
                          return rule.direction === 'asc' ? cmp : -cmp;
                        }
                      }
                      return a.id.localeCompare(b.id);
                    });

                  if (pageItems.length === 0) {
                    return (
                      <Box sx={{ textAlign: 'center', py: 4, color: '#94A3B8' }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, color: '#64748B', mb: 0.5 }}>
                          {pageUnfilteredItems.length === 0 ? 'No takeoffs yet' : 'No matches'}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#94A3B8' }}>
                          {pageUnfilteredItems.length === 0
                            ? 'Use the toolbar to add linear, area, or count takeoffs.'
                            : 'Try adjusting the estimate filter.'}
                        </Typography>
                      </Box>
                    );
                  }

                  let lastGroup = '';
                  return pageItems.map((m) => {
                    const groupKey = `${m.type}|${m.label || '(unlabeled)'}`;
                    const showGroupHeader = groupKey !== lastGroup;
                    lastGroup = groupKey;
                    const selected = selectedMeasurementId === m.id;

                    const typeColor = m.type === 'count' ? '#EF4444' : m.type === 'linear' ? '#2563EB' : '#16A34A';
                    const typeIcon = m.type === 'count' ? '🔴' : m.type === 'linear' ? '📏' : '🟩';
                    const summary = m.type === 'count'
                      ? ((m as CountMeasurement).isNonGraphical ? `Qty ${(m as CountMeasurement).value}` : `Point #${(m as CountMeasurement).value}`)
                      : m.type === 'linear'
                        ? `${(m as LinearMeasurement).length.toFixed(2)} ${(m as LinearMeasurement).unit}${(m as LinearMeasurement).isNonGraphical ? ' (table entry)' : ''}`
                        : `${(m as AreaMeasurement).area.toFixed(2)} ${(m as AreaMeasurement).unit}²${(m as AreaMeasurement).isNonGraphical ? ' (table entry)' : ''}`;

                    return (
                      <Box key={m.id}>
                        {showGroupHeader && (
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 1.5, mb: 0.5 }}>
                            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: typeColor, flexShrink: 0 }} />
                            <Typography variant="caption" sx={{ color: '#475569', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                              {m.label || '(unlabeled)'}
                            </Typography>
                          </Box>
                        )}
                        <Box
                          onClick={() => setSelectedMeasurementId(m.id)}
                          sx={{
                            mt: 0.5,
                            p: 1,
                            borderRadius: 1.5,
                            border: selected ? `1.5px solid ${typeColor}` : '1px solid #E2E8F0',
                            backgroundColor: selected ? `${typeColor}08` : '#FAFBFC',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 1,
                            transition: 'all 0.15s',
                            '&:hover': { borderColor: typeColor, bgcolor: `${typeColor}06` },
                          }}
                        >
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography variant="body2" sx={{ fontWeight: 600, color: '#1E293B', fontSize: 12 }}>{summary}</Typography>
                            {m.location && <Typography variant="caption" sx={{ color: '#64748B', fontSize: 11 }}>📍 {m.location}</Typography>}
                          </Box>
                          <IconButton
                            size="small"
                            onClick={(e) => {
                              e.stopPropagation();
                              const itemToEdit = measurements.find(x => x.id === m.id);
                              if (itemToEdit && itemToEdit.type === 'count') {
                                setEditLabel(itemToEdit.label || '');
                                setEditLocation(itemToEdit.location || '');
                                setEditEstimateId(itemToEdit.estimate_id ?? null);
                                setEditMarkerColor(itemToEdit.markerColor || '#EF4444');
                                setEditMarkerShape(itemToEdit.markerShape || 'circle');
                                setEditSpec(null);
                                setEditItem(null);
                                setEditItemOptions([]);
                              }
                              setSelectedMeasurementId(m.id);
                            }}
                            sx={{ color: typeColor, flexShrink: 0 }}
                            title="Edit takeoff"
                          >
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Box>
                      </Box>
                    );
                  });
                })()}
              </Box>

              {/* Selected count editor */}
              {(() => {
                const selected = measurements.find((m) => m.id === selectedMeasurementId);
                if (!selected || selected.type !== 'count') return null;

                return (
                  <Box sx={{ mt: 1.5, p: 1.5, border: '1px solid #E2E8F0', borderRadius: 2, backgroundColor: '#F8FAFC' }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: '#0F172A', fontSize: 13 }}>
                      Edit Count Item
                    </Typography>

                    <TextField
                      label="Label"
                      size="small"
                      fullWidth
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      sx={{ mb: 1 }}
                    />
                    <TextField
                      label="Location"
                      size="small"
                      fullWidth
                      value={editLocation}
                      onChange={(e) => setEditLocation(e.target.value)}
                      sx={{ mb: 1 }}
                    />

                    <Autocomplete
                      options={estimateOptions}
                      value={estimateOptions.find((opt) => Number(opt.id) === Number(editEstimateId)) || null}
                      getOptionLabel={(opt) => getEstimateDisplayLabel(opt)}
                      onChange={(_e, val) => {
                        if (val?.is_locked) {
                          const lockedLabel = getEstimateDisplayTitle(val) || `Estimate ${val.id}`;
                          setError(`Cannot change locked estimate "${lockedLabel}"`);
                          return;
                        }
                        setEditEstimateId(val?.id ?? null);
                      }}
                      disabled={estimateOptions.length === 0}
                      size="small"
                      sx={{ mb: 1 }}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          label="Estimate"
                          placeholder="Select estimate"
                          size="small"
                        />
                      )}
                    />

                    <Autocomplete
                      options={specOptions}
                      value={editSpec}
                      onChange={(_e, val) => {
                        setEditSpec(val);
                        setEditItem(null);
                        if (val) void fetchEditItemOptions(val, 'count');
                        else setEditItemOptions([]);
                      }}
                      renderInput={(params) => (
                        <TextField {...params} label="Spec (optional)" size="small" sx={{ mb: 1 }} />
                      )}
                    />

                    <Autocomplete
                      options={editItemOptions}
                      loading={loadingEditItems}
                      disabled={!editSpec}
                      value={editItem}
                      getOptionLabel={(opt) => `${opt.item_code} – ${opt.item_name}`}
                      isOptionEqualToValue={(a, b) => a.id === b.id}
                      onChange={(_e, val) => setEditItem(val)}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          label="Change item"
                          size="small"
                          sx={{ mb: 1 }}
                          InputProps={{
                            ...params.InputProps,
                            endAdornment: (
                              <>
                                {loadingEditItems && <CircularProgress size={16} />}
                                {params.InputProps.endAdornment}
                              </>
                            ),
                          }}
                        />
                      )}
                    />

                    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 1 }}>
                      {MARKER_COLORS.map((c) => (
                        <Box
                          key={`edit-${c.value}`}
                          onClick={() => setEditMarkerColor(c.value)}
                          title={c.label}
                          sx={{
                            width: 22,
                            height: 22,
                            borderRadius: '50%',
                            backgroundColor: c.value,
                            cursor: 'pointer',
                            border: editMarkerColor === c.value ? '2px solid #1C2526' : '1px solid #ddd',
                          }}
                        />
                      ))}
                    </Box>

                    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 1 }}>
                      {MARKER_SHAPES.map((s) => (
                        <Box
                          key={`edit-shape-${s.value}`}
                          onClick={() => setEditMarkerShape(s.value)}
                          sx={{
                            width: 32,
                            height: 28,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            border: editMarkerShape === s.value ? `2px solid ${editMarkerColor}` : '1px solid #ddd',
                            borderRadius: 1,
                            color: editMarkerShape === s.value ? editMarkerColor : '#666',
                          }}
                        >
                          {s.icon}
                        </Box>
                      ))}
                    </Box>

                    <Button
                      variant="contained"
                      fullWidth
                      onClick={applyCountEdits}
                      sx={{ mb: 1, bgcolor: '#2563EB', '&:hover': { bgcolor: '#1D4ED8' }, fontWeight: 600, textTransform: 'none' }}
                    >
                      Apply Changes
                    </Button>

                    <Button
                      variant="outlined"
                      fullWidth
                      color="error"
                      onClick={() => {
                        setMeasurements((prev) => prev.filter((x) => x.id !== selected.id));
                        setSelectedMeasurementId(null);
                      }}
                      startIcon={<DeleteIcon />}
                    >
                      Delete selected item
                    </Button>

                    <Typography variant="caption" sx={{ mt: 1, display: 'block', color: '#94A3B8', fontStyle: 'italic' }}>
                      Tip: drag a count marker on the drawing to reposition it.
                    </Typography>
                  </Box>
                );
              })()}

              {/* Resize Handle */}
              <Box
                onMouseDown={handleResizeStart}
                sx={{
                  position: 'absolute',
                  right: 0,
                  top: 0,
                  bottom: 0,
                  width: 4,
                  cursor: 'col-resize',
                  backgroundColor: isResizing ? '#2563EB' : 'transparent',
                  transition: 'background-color 0.2s',
                  '&:hover': { backgroundColor: '#93C5FD' },
                }}
              />
            </Paper>
          )}

          {loading && (
            <Box sx={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '100%', width: '100%', gap: 1.5 }}>
              <CircularProgress size={36} sx={{ color: '#2563EB' }} />
              <Typography variant="body2" sx={{ color: '#64748B', fontWeight: 500 }}>Loading PDF…</Typography>
            </Box>
          )}
          
          {error && (
            <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', width: '100%' }}>
              <Box sx={{ p: 3, bgcolor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 2, maxWidth: 400, textAlign: 'center' }}>
                <Typography variant="body2" sx={{ color: '#DC2626', fontWeight: 600 }}>Failed to load PDF</Typography>
                <Typography variant="caption" sx={{ color: '#EF4444', display: 'block', mt: 0.5 }}>{error}</Typography>
              </Box>
            </Box>
          )}
          
          {!loading && !error && (
            <Box ref={viewerPaneRef} sx={{ display: 'flex', gap: 2, width: '100%', height: '100%', overflow: 'auto', flex: 1 }}>
              {/* PDF Canvas Container */}
              <Box sx={{ position: 'relative', display: 'inline-block', flex: 1 }}>
                <canvas 
                  ref={canvasRef} 
                  style={{ 
                    display: 'block', 
                    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                    backgroundColor: 'white'
                  }} 
                />
                <canvas
                  ref={overlayCanvasRef}
                  onMouseDown={handleCanvasMouseDown}
                  onMouseMove={handleCanvasMouseMove}
                  onMouseUp={handleCanvasMouseUp}
                  onMouseLeave={handleCanvasMouseUp}
                  onDoubleClick={handleCanvasDoubleClick}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    pointerEvents: 'auto',
                    cursor: calibrating > 0 ? 'crosshair' : activeTool === 'none' ? (isPanning ? 'grabbing' : 'grab') : 'crosshair'
                  }}
                />
              </Box>

              {/* Right Toolbar - Always Visible & Sticky */}
              <Box sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
                p: 1,
                backgroundColor: '#1C2526',
                borderRadius: 1,
                flexShrink: 0,
                height: 'fit-content',
                maxHeight: '100%',
                overflow: 'auto',
                position: 'sticky',
                right: 0,
                top: 0,
                zIndex: 10,
                pointerEvents: 'auto',
              }}>
                {/* Zoom Controls */}
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                  <IconButton
                    size="small"
                    onClick={handleZoomOut}
                    disabled={scale <= 0.1}
                    title="Zoom out"
                    sx={{
                      color: '#D4BF91',
                      backgroundColor: 'rgba(212, 191, 145, 0.1)',
                      '&:hover': { backgroundColor: 'rgba(212, 191, 145, 0.2)' },
                      '&.Mui-disabled': { color: 'rgba(212, 191, 145, 0.3)' },
                    }}
                  >
                    <ZoomOutIcon fontSize="small" />
                  </IconButton>
                  <Typography
                    variant="caption"
                    sx={{
                      color: '#D4BF91',
                      textAlign: 'center',
                      fontWeight: 600,
                      px: 0.5,
                    }}
                  >
                    {Math.round(scale * 100)}%
                  </Typography>
                  <IconButton
                    size="small"
                    onClick={handleZoomIn}
                    disabled={scale >= 3.0}
                    title="Zoom in"
                    sx={{
                      color: '#D4BF91',
                      backgroundColor: 'rgba(212, 191, 145, 0.1)',
                      '&:hover': { backgroundColor: 'rgba(212, 191, 145, 0.2)' },
                      '&.Mui-disabled': { color: 'rgba(212, 191, 145, 0.3)' },
                    }}
                  >
                    <ZoomInIcon fontSize="small" />
                  </IconButton>
                </Box>

                <Divider sx={{ my: 0.5, backgroundColor: 'rgba(212, 191, 145, 0.2)' }} />

                {/* Navigation Controls */}
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                  <IconButton
                    size="small"
                    onClick={handlePrevPage}
                    disabled={currentPage <= 1}
                    title="Previous page"
                    sx={{
                      color: '#D4BF91',
                      backgroundColor: 'rgba(212, 191, 145, 0.1)',
                      '&:hover': { backgroundColor: 'rgba(212, 191, 145, 0.2)' },
                      '&.Mui-disabled': { color: 'rgba(212, 191, 145, 0.3)' },
                    }}
                  >
                    <PrevIcon fontSize="small" />
                  </IconButton>
                  <Typography
                    variant="caption"
                    sx={{
                      color: '#D4BF91',
                      textAlign: 'center',
                      fontWeight: 600,
                      px: 0.5,
                    }}
                  >
                    {currentPage}/{totalPages}
                  </Typography>
                  <IconButton
                    size="small"
                    onClick={handleNextPage}
                    disabled={currentPage >= totalPages}
                    title="Next page"
                    sx={{
                      color: '#D4BF91',
                      backgroundColor: 'rgba(212, 191, 145, 0.1)',
                      '&:hover': { backgroundColor: 'rgba(212, 191, 145, 0.2)' },
                      '&.Mui-disabled': { color: 'rgba(212, 191, 145, 0.3)' },
                    }}
                  >
                    <NextIcon fontSize="small" />
                  </IconButton>
                </Box>

                <Divider sx={{ my: 0.5, backgroundColor: 'rgba(212, 191, 145, 0.2)' }} />

                {/* Takeoff Tools */}
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                  <IconButton
                    size="small"
                    onClick={() => setActiveTool('none')}
                    className={activeTool === 'none' ? 'active' : ''}
                    title="Pan / Hand (Space bar)"
                    sx={{
                      color: '#D4BF91',
                      backgroundColor: activeTool === 'none' ? 'rgba(212, 191, 145, 0.3)' : 'rgba(212, 191, 145, 0.1)',
                      '&:hover': { backgroundColor: 'rgba(212, 191, 145, 0.2)' },
                    }}
                  >
                    <PanIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    onClick={() => openTakeoffDialog('linear')}
                    className={activeTool === 'linear' ? 'active' : ''}
                    title="Linear Measurement (L)"
                    sx={{
                      color: '#D4BF91',
                      backgroundColor: activeTool === 'linear' ? 'rgba(212, 191, 145, 0.3)' : 'rgba(212, 191, 145, 0.1)',
                      '&:hover': { backgroundColor: 'rgba(212, 191, 145, 0.2)' },
                    }}
                  >
                    <RulerIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    onClick={() => openTakeoffDialog('area')}
                    className={activeTool === 'area' ? 'active' : ''}
                    title="Area Measurement (A)"
                    sx={{
                      color: '#D4BF91',
                      backgroundColor: activeTool === 'area' ? 'rgba(212, 191, 145, 0.3)' : 'rgba(212, 191, 145, 0.1)',
                      '&:hover': { backgroundColor: 'rgba(212, 191, 145, 0.2)' },
                    }}
                  >
                    <AreaIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    onClick={() => openTakeoffDialog('count')}
                    className={activeTool === 'count' ? 'active' : ''}
                    title="Count (C)"
                    sx={{
                      color: '#D4BF91',
                      backgroundColor: activeTool === 'count' ? 'rgba(212, 191, 145, 0.3)' : 'rgba(212, 191, 145, 0.1)',
                      '&:hover': { backgroundColor: 'rgba(212, 191, 145, 0.2)' },
                    }}
                  >
                    <CountIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    onClick={() => setActiveTool(activeTool === 'annotate' ? 'none' : 'annotate')}
                    className={activeTool === 'annotate' ? 'active' : ''}
                    title="Add Annotation (N)"
                    sx={{
                      color: '#D4BF91',
                      backgroundColor: activeTool === 'annotate' ? 'rgba(212, 191, 145, 0.3)' : 'rgba(212, 191, 145, 0.1)',
                      '&:hover': { backgroundColor: 'rgba(212, 191, 145, 0.2)' },
                    }}
                  >
                    <AnnotateIcon fontSize="small" />
                  </IconButton>
                </Box>
              </Box>
            </Box>
          )}
        </Box>

        {/* ── Bottom Status Bar ── */}
        <Box sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          px: 2,
          py: 0.5,
          backgroundColor: '#0F172A',
          borderTop: '1px solid rgba(255,255,255,0.08)',
          flexShrink: 0,
          flexWrap: 'wrap',
        }}>
          {/* Zoom level */}
          <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.45)', minWidth: 40, fontFamily: 'monospace', fontSize: 11 }}>
            {Math.round(scale * 100)}%
          </Typography>

          <Box sx={{ width: '1px', height: 14, bgcolor: 'rgba(255,255,255,0.12)' }} />

          {/* Scale label */}
          <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.35)', fontWeight: 600, letterSpacing: 0.5, textTransform: 'uppercase', fontSize: 10 }}>
            Scale
          </Typography>

          {/* px/unit field */}
          <TextField
            size="small"
            label="px / unit"
            value={scaleFactor}
            onChange={(e) => setScaleFactor(Number(e.target.value) || 1)}
            sx={{
              width: 90,
              '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.35)', fontSize: 10 },
              '& .MuiOutlinedInput-root': {
                color: 'rgba(255,255,255,0.8)',
                fontSize: 12,
                '& fieldset': { borderColor: 'rgba(255,255,255,0.15)' },
                '&:hover fieldset': { borderColor: 'rgba(255,255,255,0.35)' },
              },
              '& .MuiInputBase-input': { py: '3px', px: '8px' },
            }}
          />

          {/* Unit dropdown */}
          <TextField
            size="small"
            select
            label="Unit"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            sx={{
              width: 68,
              '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.35)', fontSize: 10 },
              '& .MuiOutlinedInput-root': {
                color: 'rgba(255,255,255,0.8)',
                fontSize: 12,
                '& fieldset': { borderColor: 'rgba(255,255,255,0.15)' },
                '&:hover fieldset': { borderColor: 'rgba(255,255,255,0.35)' },
              },
              '& .MuiInputBase-input': { py: '3px', px: '8px' },
              '& .MuiSelect-icon': { color: 'rgba(255,255,255,0.4)' },
            }}
          >
            <MenuItem value="ft">ft</MenuItem>
            <MenuItem value="in">in</MenuItem>
            <MenuItem value="m">m</MenuItem>
            <MenuItem value="cm">cm</MenuItem>
          </TextField>

          <Box sx={{ width: '1px', height: 14, bgcolor: 'rgba(255,255,255,0.12)' }} />

          {/* Preset scale dropdown */}
          <TextField
            size="small"
            select
            label="Drawing Scale"
            value={presetScaleKey}
            onChange={(e) => handleApplyPresetScale(e.target.value)}
            sx={{
              width: 145,
              '& .MuiInputLabel-root': { color: 'rgba(255,255,255,0.35)', fontSize: 10 },
              '& .MuiOutlinedInput-root': {
                color: 'rgba(255,255,255,0.85)',
                fontSize: 12,
                '& fieldset': { borderColor: presetScaleKey ? '#34d399' : 'rgba(255,255,255,0.15)' },
                '&:hover fieldset': { borderColor: 'rgba(255,255,255,0.4)' },
              },
              '& .MuiInputBase-input': { py: '3px', px: '8px' },
              '& .MuiSelect-icon': { color: 'rgba(255,255,255,0.4)' },
            }}
          >
            <MenuItem value=""><em style={{ color: '#999', fontSize: 11 }}>— Custom / Manual —</em></MenuItem>
            <MenuItem disabled sx={{ fontSize: 10, color: '#888', py: 0.25 }}>── Architectural ──</MenuItem>
            {SCALE_PRESETS.filter(p => p.key.startsWith('arch')).map(p => (
              <MenuItem key={p.key} value={p.key} sx={{ fontSize: 12 }}>{p.label}</MenuItem>
            ))}
            <MenuItem disabled sx={{ fontSize: 10, color: '#888', py: 0.25 }}>── Engineering ──</MenuItem>
            {SCALE_PRESETS.filter(p => p.key.startsWith('eng')).map(p => (
              <MenuItem key={p.key} value={p.key} sx={{ fontSize: 12 }}>{p.label}</MenuItem>
            ))}
            <MenuItem disabled sx={{ fontSize: 10, color: '#888', py: 0.25 }}>── Civil ──</MenuItem>
            {SCALE_PRESETS.filter(p => p.key.startsWith('civ')).map(p => (
              <MenuItem key={p.key} value={p.key} sx={{ fontSize: 12 }}>{p.label}</MenuItem>
            ))}
          </TextField>

          <Box sx={{ width: '1px', height: 14, bgcolor: 'rgba(255,255,255,0.12)' }} />

          {/* Calibration status */}
          {scaleCalibrated ? (
            <Typography variant="caption" sx={{ color: '#34d399', fontWeight: 600, fontSize: 11 }}>
              ✓ {presetScaleKey
                ? SCALE_PRESETS.find(p => p.key === presetScaleKey)?.label
                : `Calibrated — ${fmtFtIn(calRealDist)}`}
            </Typography>
          ) : (
            <Typography variant="caption" sx={{ color: '#FCD34D', fontSize: 11 }}>
              ⚠ Not calibrated
            </Typography>
          )}

          <Box sx={{ width: '1px', height: 14, bgcolor: 'rgba(255,255,255,0.12)' }} />
          <Typography
            variant="caption"
            sx={{
              color: licenseStatusColor[licenseState.status],
              fontWeight: 700,
              fontSize: 11,
              letterSpacing: 0.2,
            }}
          >
            License: {licenseLabel}
          </Typography>

          {/* Page indicator — pushed to right */}
          <Box sx={{ flex: 1 }} />
          {totalPages > 1 && (
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.3)', fontSize: 11, fontFamily: 'monospace' }}>
              {currentPage} / {totalPages}
            </Typography>
          )}
        </Box>
      </Paper>
    </Modal>

    {/* ── Takeoff Setup Dialog ── */}
    <Dialog
      open={takeoffDialogOpen}
      onClose={() => setTakeoffDialogOpen(false)}
      maxWidth="sm"
      fullWidth
      PaperProps={{ sx: { borderRadius: 2 } }}
    >
      <DialogTitle sx={{ backgroundColor: '#1C2526', color: '#D4BF91', fontWeight: 700 }}>
        {pendingTool === 'count' && '🔴 New Count Item'}
        {pendingTool === 'linear' && '📏 New Linear Item'}
        {pendingTool === 'area' && '🟩 New Area Item'}
      </DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2 }}>
        <Autocomplete
          options={estimateOptions}
          value={estimateOptions.find((opt) => Number(opt.id) === Number(dlgEstimateId)) || null}
          getOptionLabel={(opt) => getEstimateDisplayLabel(opt)}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          onChange={(_e, val) => {
            if (val?.is_locked) {
              const lockedLabel = getEstimateDisplayTitle(val) || `Estimate ${val.id}`;
              setError(`Cannot select locked estimate "${lockedLabel}"`);
              return;
            }
            setDlgEstimateId(val?.id ?? null);
          }}
          loading={loadingEstimates}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Estimate"
              size="small"
              required
              helperText="This takeoff will be assigned to the selected estimate"
              InputProps={{
                ...params.InputProps,
                endAdornment: (
                  <>
                    {loadingEstimates && <CircularProgress size={16} />}
                    {params.InputProps.endAdornment}
                  </>
                ),
              }}
            />
          )}
        />

        {/* Drawing Label */}
        <TextField
          label="Drawing Label"
          placeholder="e.g. Floor 2 – North Wing"
          value={dlgDrawingLabel}
          onChange={(e) => setDlgDrawingLabel(e.target.value)}
          fullWidth
          size="small"
          helperText="A free-text name for this group of takeoffs"
        />

        {/* Location */}
        <TextField
          label="Location"
          placeholder="e.g. Basement, Level 3, Roof"
          value={dlgLocation}
          onChange={(e) => setDlgLocation(e.target.value)}
          fullWidth
          size="small"
        />

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Checkbox
            checked={dlgNonGraphical}
            onChange={(e) => setDlgNonGraphical(e.target.checked)}
            sx={{ p: 0.5 }}
          />
          <Typography variant="body2" sx={{ color: '#334155' }}>
            Non-graphical takeoff (table/schedule entry on this sheet)
          </Typography>
        </Box>

        {dlgNonGraphical && (
          <TextField
            label={pendingTool === 'count' ? 'Quantity (ea)' : pendingTool === 'area' ? `Quantity (sq ${unit})` : `Quantity (${unit})`}
            type="number"
            size="small"
            value={dlgManualQuantity}
            onChange={(e) => setDlgManualQuantity(e.target.value)}
            inputProps={{ min: 0, step: 0.01 }}
            helperText="Creates a takeoff record without placing geometry on the drawing."
            fullWidth
          />
        )}

        {/* Marker Style — only relevant for count takeoffs */}
        {pendingTool === 'count' && (
          <>
            <Divider><Chip label="Marker Style" size="small" /></Divider>
            {/* Color Swatches */}
            <Box>
              <Typography variant="caption" color="textSecondary" sx={{ mb: 0.5, display: 'block' }}>Color</Typography>
              <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                {MARKER_COLORS.map((c) => (
                  <Box
                    key={c.value}
                    title={c.label}
                    onClick={() => setDlgMarkerColor(c.value)}
                    sx={{
                      width: 28, height: 28, borderRadius: '50%',
                      backgroundColor: c.value,
                      cursor: 'pointer',
                      border: dlgMarkerColor === c.value ? '3px solid #1C2526' : '2px solid transparent',
                      outline: dlgMarkerColor === c.value ? `2px solid ${c.value}` : 'none',
                      outlineOffset: 2,
                      transition: 'transform 0.1s',
                      '&:hover': { transform: 'scale(1.2)' },
                    }}
                  />
                ))}
              </Box>
            </Box>
            {/* Shape Selector */}
            <Box>
              <Typography variant="caption" color="textSecondary" sx={{ mb: 0.5, display: 'block' }}>Shape</Typography>
              <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                {MARKER_SHAPES.map((s) => (
                  <Box
                    key={s.value}
                    title={s.label}
                    onClick={() => setDlgMarkerShape(s.value)}
                    sx={{
                      width: 40, height: 36,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: '1.4rem',
                      color: dlgMarkerShape === s.value ? dlgMarkerColor : '#555',
                      border: dlgMarkerShape === s.value ? `2px solid ${dlgMarkerColor}` : '2px solid #ddd',
                      borderRadius: 1,
                      cursor: 'pointer',
                      backgroundColor: dlgMarkerShape === s.value ? 'rgba(0,0,0,0.05)' : 'transparent',
                      transition: 'all 0.1s',
                      '&:hover': { borderColor: dlgMarkerColor, color: dlgMarkerColor },
                    }}
                  >
                    {s.icon}
                  </Box>
                ))}
              </Box>
            </Box>
          </>
        )}

        <Divider><Chip label="Material Lookup" size="small" /></Divider>

        {/* Specification (cost code) */}
        <Autocomplete
          options={specOptions}
          loading={loadingSpecs}
          value={dlgSpec}
          onChange={(_e, val) => {
            setDlgSpec(val);
            setDlgItem(null);
            setDlgHeightFt('');
            if (val) void fetchItemOptions(val, pendingTool);
            else setItemOptions([]);
          }}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Specification (CSI / Cost Code)"
              size="small"
              placeholder="Search spec…"
              InputProps={{
                ...params.InputProps,
                endAdornment: (
                  <>
                    {loadingSpecs && <CircularProgress size={16} />}
                    {params.InputProps.endAdornment}
                  </>
                ),
              }}
            />
          )}
        />

        {/* Item */}
        <Box sx={{ p: 1.5, border: '1px solid #E2E8F0', borderRadius: 2, backgroundColor: '#FBFDFF', display: 'grid', gap: 1.25, position: 'relative', pb: 5 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
            Primary Item
          </Typography>

          <Autocomplete
            options={itemOptions}
            loading={loadingItems}
            disabled={!dlgSpec}
            value={dlgItem}
            getOptionLabel={(opt) => `${opt.item_code} – ${opt.item_name}`}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            onChange={(_e, val) => {
              setDlgItem(val);
              if (!requiresHeightForMaterial(val)) {
                setDlgHeightFt('');
              }
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Item"
                size="small"
                placeholder={dlgSpec ? 'Select item…' : 'Choose a spec first'}
              />
            )}
            renderOption={(props, opt) => (
              <li {...props} key={opt.id}>
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>{opt.item_code} – {opt.item_name}</Typography>
                  <Typography variant="caption" color="textSecondary">
                    {opt.unit_of_measure} · ${opt.unit_cost.toFixed(2)}
                  </Typography>
                </Box>
              </li>
            )}
          />

          {pendingTool === 'linear' && requiresHeightForMaterial(dlgItem) && (
            <TextField
              label="Height (ft)"
              size="small"
              type="number"
              value={dlgHeightFt}
              onChange={(e) => setDlgHeightFt(e.target.value)}
              inputProps={{ min: 0, step: 0.1 }}
              helperText="Used to calculate square feet for rigid sheet wall protection"
              fullWidth
            />
          )}

          <Box sx={{ position: 'absolute', left: 12, bottom: 10 }}>
            <Button
              size="small"
              variant="outlined"
              onClick={() => {
                setNewItemFormOpen((prev) => !prev);
                setNewItemError(null);
                if (!newItemFormOpen) {
                  setNewItemDraft((prev) => ({
                    ...prev,
                    cost_code: prev.cost_code || dlgSpec || '',
                    item_name: prev.item_name || (dlgDrawingLabel || ''),
                    item_code: prev.item_code || suggestNewItemCode(dlgDrawingLabel || dlgSpec || 'NEW ITEM'),
                  }));
                }
              }}
              sx={{ textTransform: 'none' }}
            >
              {newItemFormOpen ? 'Hide New Item Form' : 'Add New Item'}
            </Button>
          </Box>
        </Box>

        <Box sx={{ p: 1.5, border: '1px solid #E2E8F0', borderRadius: 2, backgroundColor: '#F8FAFC', display: 'grid', gap: 1.25 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
            Add Item
          </Typography>

          <Autocomplete
            options={itemOptions}
            loading={loadingItems}
            disabled={!dlgSpec}
            value={takeoffItemToAdd}
            getOptionLabel={(opt) => `${opt.item_code} – ${opt.item_name}`}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            onChange={(_e, val) => setTakeoffItemToAdd(val)}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Additional Item"
                size="small"
                placeholder={dlgSpec ? 'Select another item…' : 'Choose a spec first'}
              />
            )}
            renderOption={(props, opt) => (
              <li {...props} key={opt.id}>
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>{opt.item_code} – {opt.item_name}</Typography>
                  <Typography variant="caption" color="textSecondary">
                    {opt.unit_of_measure} · ${opt.unit_cost.toFixed(2)}
                  </Typography>
                </Box>
              </li>
            )}
          />

          <Button
            size="small"
            variant="outlined"
            onClick={addTakeoffItem}
            disabled={!takeoffItemToAdd}
            sx={{ textTransform: 'none', justifySelf: 'flex-start' }}
          >
            Add Item
          </Button>

          {takeoffExtraItems.length > 0 && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
              {takeoffExtraItems.map((item) => (
                <Chip
                  key={item.id}
                  size="small"
                  label={`${item.item_code} – ${item.item_name}`}
                  onDelete={() => setTakeoffExtraItems((prev) => prev.filter((x) => x.id !== item.id))}
                />
              ))}
            </Box>
          )}
        </Box>

        {newItemFormOpen && (
          <Box sx={{ p: 1.5, border: '1px solid #E2E8F0', borderRadius: 2, backgroundColor: '#F8FAFC', display: 'grid', gap: 1.25 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
              Create New Material Item
            </Typography>

            <TextField
              label="Item Code"
              size="small"
              value={newItemDraft.item_code}
              onChange={(e) => setNewItemDraft((prev) => ({ ...prev, item_code: e.target.value.toUpperCase() }))}
              helperText="Unique code used in the database"
              fullWidth
            />
            <TextField
              label="Item Name"
              size="small"
              value={newItemDraft.item_name}
              onChange={(e) => {
                const value = e.target.value;
                setNewItemDraft((prev) => ({
                  ...prev,
                  item_name: value,
                  item_code: prev.item_code.trim() ? prev.item_code : suggestNewItemCode(value),
                }));
              }}
              fullWidth
            />
            <TextField
              label="Specification / Cost Code"
              size="small"
              value={newItemDraft.cost_code}
              onChange={(e) => setNewItemDraft((prev) => ({ ...prev, cost_code: e.target.value }))}
              helperText="Optional, but recommended so the item appears in the right spec group"
              fullWidth
            />
            <TextField
              label="Unit of Measure"
              size="small"
              value={newItemDraft.unit_of_measure}
              onChange={(e) => setNewItemDraft((prev) => ({ ...prev, unit_of_measure: e.target.value.toUpperCase() }))}
              fullWidth
            />
            <TextField
              label="Unit Cost"
              size="small"
              type="number"
              value={newItemDraft.unit_cost}
              onChange={(e) => setNewItemDraft((prev) => ({ ...prev, unit_cost: e.target.value }))}
              inputProps={{ min: 0, step: 0.01 }}
              fullWidth
            />
            <TextField
              label="Install Time (hours)"
              size="small"
              type="number"
              value={newItemDraft.estimated_install_time_hours}
              onChange={(e) => setNewItemDraft((prev) => ({ ...prev, estimated_install_time_hours: e.target.value }))}
              inputProps={{ min: 0, step: 0.1 }}
              helperText="Used later for takeoff-to-labor conversions"
              fullWidth
            />
            <TextField
              label="Notes"
              size="small"
              value={newItemDraft.notes}
              onChange={(e) => setNewItemDraft((prev) => ({ ...prev, notes: e.target.value }))}
              multiline
              minRows={2}
              fullWidth
            />

            {newItemError && <Alert severity="error">{newItemError}</Alert>}

            <Button
              variant="contained"
              onClick={createNewMaterialFromDialog}
              disabled={newItemSaving || !newItemDraft.item_name.trim()}
              sx={{ bgcolor: '#2563EB', '&:hover': { bgcolor: '#1D4ED8' }, textTransform: 'none' }}
            >
              {newItemSaving ? 'Creating…' : 'Create & Use This Item'}
            </Button>
          </Box>
        )}

        {/* Preview of the label that will be applied */}
        {(dlgDrawingLabel || dlgItem || takeoffExtraItems.length > 0) && (
          <Box sx={{ p: 1, backgroundColor: '#F8F9FA', borderRadius: 1 }}>
            <Typography variant="caption" color="textSecondary">Label that will appear on drawing:</Typography>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {summarizeTakeoffItems([dlgItem, ...takeoffExtraItems]) || dlgDrawingLabel}
            </Typography>
            {dlgLocation && <Typography variant="caption" color="textSecondary">📍 {dlgLocation}</Typography>}
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={resetTakeoffDialog} color="inherit">Cancel</Button>
        <Button
          onClick={confirmTakeoffDialog}
          variant="contained"
          disabled={!dlgDrawingLabel && !dlgItem}
          sx={{ backgroundColor: '#1C2526', color: '#D4BF91', '&:hover': { backgroundColor: '#2e3a3b' } }}
        >
          {dlgNonGraphical
            ? 'Add Non-Graphical Takeoff'
            : `Start ${pendingTool === 'count' ? 'Counting' : pendingTool === 'linear' ? 'Measuring' : 'Drawing Area'}`}
        </Button>
      </DialogActions>
    </Dialog>

    <Dialog
      open={createEstimateDialogOpen}
      onClose={() => setCreateEstimateDialogOpen(false)}
      maxWidth="xs"
      fullWidth
    >
      <DialogTitle>Create Estimate</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" sx={{ mb: 2 }}>
          This drawing needs a current estimate before takeoffs can be linked.
        </Typography>
        <TextField
          fullWidth
          size="small"
          label="Estimate title"
          value={newEstimateTitle}
          onChange={(e) => setNewEstimateTitle(e.target.value)}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setCreateEstimateDialogOpen(false)} color="inherit">Cancel</Button>
        <Button
          onClick={createEstimateAndLink}
          variant="contained"
          disabled={creatingEstimate || !newEstimateTitle.trim()}
          sx={{ backgroundColor: '#1C2526', color: '#D4BF91', '&:hover': { backgroundColor: '#2e3a3b' } }}
        >
          {creatingEstimate ? 'Creating…' : 'Create Estimate'}
        </Button>
      </DialogActions>
    </Dialog>

    <Dialog open={licenseDialogOpen} onClose={() => setLicenseDialogOpen(false)} maxWidth="sm" fullWidth>
      <DialogTitle>License</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" sx={{ mb: 1.5 }}>
          Enter your USISPDF / DPF Viewer license key.
        </Typography>
        <Chip
          size="small"
          sx={{ mb: 1.5 }}
          color={licenseState.status === 'licensed' ? 'success' : (licenseState.status === 'trial' ? 'warning' : 'error')}
          label={licenseState.status === 'licensed' ? 'Licensed' : (licenseState.status === 'trial' ? `Trial (${licenseState.trialDaysLeft} days left)` : 'Expired')}
        />
        <TextField
          fullWidth
          label="License Key"
          placeholder="USISPDF-XXXX-XXXX-XXXX"
          value={licenseInput}
          onChange={(e) => setLicenseInput(e.target.value.toUpperCase())}
          helperText="Set VITE_LICENSE_API_URL to validate against your license server."
        />
        {(licenseNotice || licenseState.message) && (
          <Alert severity={licenseState.status === 'expired' ? 'error' : 'info'} sx={{ mt: 1.5 }}>
            {licenseNotice || licenseState.message}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setLicenseDialogOpen(false)} color="inherit">Close</Button>
        <Button variant="contained" onClick={handleValidateLicense} disabled={licenseSaving || !licenseInput.trim()}>
          {licenseSaving ? 'Validating…' : 'Validate'}
        </Button>
      </DialogActions>
    </Dialog>

    <Dialog open={aboutDialogOpen} onClose={() => setAboutDialogOpen(false)} maxWidth="sm" fullWidth>
      <DialogTitle>About USISPDF / DPF Viewer</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" sx={{ mb: 1 }}>
          USISPDF is a production-grade digital plan and takeoff viewer built for estimating and field coordination.
        </Typography>
        <Typography variant="body2" sx={{ mb: 0.5 }}><strong>Version:</strong> 1.0.0-rc.1</Typography>
        <Typography variant="body2" sx={{ mb: 0.5 }}><strong>Build channel:</strong> Release Candidate</Typography>
        <Typography variant="body2" sx={{ mb: 1.5 }}>
          <strong>License status:</strong> {licenseState.status === 'licensed' ? 'Licensed' : (licenseState.status === 'trial' ? `Trial (${licenseState.trialDaysLeft} days left)` : 'Expired')}
        </Typography>

        <Divider sx={{ mb: 1.5 }} />
        <Typography variant="subtitle2" sx={{ mb: 0.75 }}>Keyboard shortcuts</Typography>
        <Typography variant="caption" display="block">L = Linear takeoff</Typography>
        <Typography variant="caption" display="block">A = Area takeoff</Typography>
        <Typography variant="caption" display="block">C = Count takeoff</Typography>
        <Typography variant="caption" display="block">N = Annotation</Typography>
        <Typography variant="caption" display="block">Space = Pan tool</Typography>
        <Typography variant="caption" display="block">← / → = Previous or next drawing</Typography>
        <Typography variant="caption" display="block">↑ / ↓ = Previous or next page</Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setAboutDialogOpen(false)} variant="contained">Close</Button>
      </DialogActions>
    </Dialog>

    {/* ── Calibration instruction banner ── */}
    {calibrating > 0 && (
      <Box sx={{
        position: 'fixed', bottom: 32, left: '50%', transform: 'translateX(-50%)',
        zIndex: 2000, bgcolor: '#1e40af', color: '#fff',
        px: 3, py: 1.5, borderRadius: 2, boxShadow: 6,
        display: 'flex', alignItems: 'center', gap: 2,
      }}>
        <Typography sx={{ fontWeight: 700 }}>
          {calibrating === 1 ? '📍 Click the START point of a known dimension' : '📍 Click the END point of that dimension'}
        </Typography>
        <Button size="small" variant="outlined" sx={{ color: '#fff', borderColor: '#fff' }}
          onClick={() => { calibratingRef.current = 0; setCalibrating(0); setCalPt1(null); calPt1Ref.current = null; setCalPt2(null); }}>
          Cancel
        </Button>
      </Box>
    )}

    {/* ── Enter real-world distance dialog ── */}
    <Dialog open={calDistDialogOpen} onClose={() => { setCalDistDialogOpen(false); setCalPt1(null); setCalPt2(null); }} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontWeight: 700 }}>How long is that line?</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 2, color: 'text.secondary' }}>
          Enter the real-world length of the line you just drew in feet and inches.
        </Typography>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
          <TextField
            label="Feet"
            type="number"
            size="small"
            value={calDraft.feet}
            onChange={(e) => setCalDraft((d) => ({ ...d, feet: e.target.value }))}
            inputProps={{ min: 0, step: 1 }}
            sx={{ flex: 1 }}
            autoFocus
            onKeyDown={(e) => { if (e.key === 'Enter') handleSaveCalibration(); }}
          />
          <Typography sx={{ fontWeight: 700, color: 'text.secondary' }}>ft</Typography>
          <TextField
            label="Inches"
            type="number"
            size="small"
            value={calDraft.inches}
            onChange={(e) => setCalDraft((d) => ({ ...d, inches: e.target.value }))}
            inputProps={{ min: 0, max: 11.99, step: 0.25 }}
            sx={{ flex: 1 }}
            onKeyDown={(e) => { if (e.key === 'Enter') handleSaveCalibration(); }}
          />
          <Typography sx={{ fontWeight: 700, color: 'text.secondary' }}>in</Typography>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => { setCalDistDialogOpen(false); setCalPt1(null); setCalPt2(null); }} color="inherit">Cancel</Button>
        <Button
          variant="contained"
          onClick={handleSaveCalibration}
          disabled={(parseFloat(calDraft.feet) || 0) * 12 + (parseFloat(calDraft.inches) || 0) <= 0}
          sx={{ bgcolor: '#F59E0B', color: '#fff', fontWeight: 700, '&:hover': { bgcolor: '#D97706' } }}
        >
          Save Scale
        </Button>
      </DialogActions>
    </Dialog>
    </>
  );
};

export default HighPerformancePdfViewer;

