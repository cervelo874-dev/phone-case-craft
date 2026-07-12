import React, { useState, useRef, useEffect } from 'react';
import { 
  Smartphone, 
  Upload, 
  RotateCw, 
  Sliders, 
  Palette, 
  Download, 
  RotateCcw, 
  Eye, 
  Scissors, 
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  FileDown,
  RefreshCw,
  Info
} from 'lucide-react';
import heic2any from 'heic2any';
import { jsPDF } from 'jspdf';
import { usePhoneModel } from './hooks/usePhoneModel';

interface TransformState {
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

interface FilterState {
  brightness: number;
  contrast: number;
  saturate: number;
  preset: 'none' | 'grayscale' | 'sepia' | 'warm' | 'cool';
}

interface FrameState {
  widthMm: number;
  color: string;
}

const PRESET_COLORS = [
  '#ffffff', '#000000', '#f43f5e', '#ec4899', '#d946ef', 
  '#a855f7', '#6366f1', '#3b82f6', '#06b6d4', '#10b981', 
  '#eab308', '#f97316'
];

export default function App() {
  const { model, changeModel, updateModel, resetModel, modelsList } = usePhoneModel();
  const [step, setStep] = useState<1 | 3 | 4>(1); // 1: 初期設定 & 画像アップ, 3: 編集, 4: 出力
  const [showCalibration, setShowCalibration] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  
  // 編集関連状態
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [transform, setTransform] = useState<TransformState>({ x: 0, y: 0, scale: 1.0, rotation: 0 });
  const [filters, setFilters] = useState<FilterState>({ brightness: 1.0, contrast: 1.0, saturate: 1.0, preset: 'none' });
  const [frame, setFrame] = useState<FrameState>({ widthMm: 0, color: '#ffffff' });
  
  // 編集モードUI
  const [activeTab, setActiveTab] = useState<'transform' | 'filters' | 'frame' | 'calibration'>('transform');
  const [previewMode, setPreviewMode] = useState<'mockup' | 'print'>('mockup'); // mockup: ケース装着, print: カード単体
  const [paperSize, setPaperSize] = useState<'a4' | '2l'>('a4');
  
  // Canvas 参照
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  
  // タッチ・ドラッグジェスチャー管理用
  const isDragging = useRef(false);
  const touchState = useRef({
    startX: 0,
    startY: 0,
    initialX: 0,
    initialY: 0,
    isPinching: false,
    initialDistance: 0,
    initialScale: 1.0,
    initialAngle: 0,
    initialRotation: 0
  });

  // 画像の初期表示寸法（フィット用）
  const [initDimensions, setInitDimensions] = useState({ w: 0, h: 0 });

  // 画像アスペクト比フィット計算
  const getInitialDimensions = (img: HTMLImageElement, cardW: number, cardH: number) => {
    const imgAspect = img.width / img.height;
    const cardAspect = cardW / cardH;
    
    let w = 0;
    let h = 0;
    if (imgAspect > cardAspect) {
      h = cardH;
      w = cardH * imgAspect;
    } else {
      w = cardW;
      h = cardW / imgAspect;
    }
    return { w, h };
  };

  // 画像ロード時のアスペクト比計算とトランスフォームの初期化
  useEffect(() => {
    if (image) {
      const cardW = model.cardDimensionsMm.width;
      const cardH = model.cardDimensionsMm.height;
      const dims = getInitialDimensions(image, cardW, cardH);
      setInitDimensions(dims);
      setTransform({ x: 0, y: 0, scale: 1.0, rotation: 0 });
    }
  }, [image, model.id]);

  // Canvasの再描画
  useEffect(() => {
    drawCanvas();
  }, [image, transform, filters, frame, model, previewMode, activeTab]);

  const drawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cardW = model.cardDimensionsMm.width;
    const cardH = model.cardDimensionsMm.height;
    
    // Canvas物理ピクセルサイズの設定（くっきり描画するため高解像度化）
    const containerWidth = Math.min(window.innerWidth - 32, 340);
    const scaleFactor = containerWidth / cardW;
    
    canvas.width = cardW * scaleFactor * window.devicePixelRatio;
    canvas.height = cardH * scaleFactor * window.devicePixelRatio;
    canvas.style.width = `${cardW * scaleFactor}px`;
    canvas.style.height = `${cardH * scaleFactor}px`;
    
    ctx.scale(scaleFactor * window.devicePixelRatio, scaleFactor * window.devicePixelRatio);
    ctx.clearRect(0, 0, cardW, cardH);

    // 1. クリップマスク（カード角丸）の作成
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, cardW, cardH, model.cardCornerRadiusMm);
    ctx.clip();

    // 背景塗り（透明部分の補填）
    ctx.fillStyle = '#12131e';
    ctx.fillRect(0, 0, cardW, cardH);

    // 2. ユーザー画像描画（フィルター・変形適用）
    if (image) {
      ctx.save();
      // フィルター適用
      let presetFilter = '';
      if (filters.preset === 'grayscale') presetFilter = 'grayscale(1)';
      if (filters.preset === 'sepia') presetFilter = 'sepia(1)';
      if (filters.preset === 'warm') presetFilter = 'sepia(0.3) saturate(1.2) hue-rotate(-10deg)';
      if (filters.preset === 'cool') presetFilter = 'saturate(0.9) hue-rotate(10deg)';
      
      ctx.filter = `brightness(${filters.brightness}) contrast(${filters.contrast}) saturate(${filters.saturate}) ${presetFilter}`.trim();
      
      // 平行移動、回転、拡大
      ctx.translate(cardW / 2 + transform.x, cardH / 2 + transform.y);
      ctx.rotate((transform.rotation * Math.PI) / 180);
      ctx.scale(transform.scale, transform.scale);
      
      // 画像を描画
      ctx.drawImage(image, -initDimensions.w / 2, -initDimensions.h / 2, initDimensions.w, initDimensions.h);
      ctx.restore();
    }

    // 3. 枠線（フレーム）の描画
    if (frame.widthMm > 0) {
      ctx.strokeStyle = frame.color;
      ctx.lineWidth = frame.widthMm * 2; // 内側クリップのため2倍
      ctx.beginPath();
      ctx.roundRect(0, 0, cardW, cardH, model.cardCornerRadiusMm);
      ctx.stroke();
    }
    
    ctx.restore(); // クリップの解除

    // 4. モックアップまたはガイド線のオーバーレイ（クリップ外）
    if (previewMode === 'mockup') {
      // ケースの陰影とカメラ穴の半透明表示
      ctx.save();
      
      // カメラ穴のくり抜き
      ctx.beginPath();
      // 外周パス
      ctx.rect(0, 0, cardW, cardH);
      // カメラ穴パス（逆回転でくり抜く）
      const cx = model.cameraCutout.offsetFromLeftMm;
      const cy = model.cameraCutout.offsetFromTopMm;
      const cw = model.cameraCutout.widthMm;
      const ch = model.cameraCutout.heightMm;
      const cr = model.cameraCutout.cornerRadiusMm || 0;
      
      if (model.cameraCutout.shape === 'rounded-square' && cr > 0) {
        ctx.roundRect(cx + cw, cy, -cw, ch, cr);
      } else if (model.cameraCutout.shape === 'circle') {
        const r = cw / 2;
        ctx.arc(cx + r, cy + r, r, 0, Math.PI * 2, true);
      } else {
        ctx.rect(cx + cw, cy, -cw, ch);
      }
      
      // カード外周とカメラ穴以外を半透明黒で覆う（ケースの枠イメージ）
      ctx.clip();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(0, 0, cardW, cardH);
      
      // ケースの枠線
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.roundRect(0, 0, cardW, cardH, model.cardCornerRadiusMm);
      ctx.stroke();
      
      ctx.restore();

      // カメラ穴のフチを描画
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (model.cameraCutout.shape === 'rounded-square' && cr > 0) {
        ctx.roundRect(cx, cy, cw, ch, cr);
      } else if (model.cameraCutout.shape === 'circle') {
        const r = cw / 2;
        ctx.arc(cx + r, cy + r, r, 0, Math.PI * 2);
      } else {
        ctx.rect(cx, cy, cw, ch);
      }
      ctx.stroke();
      
      // カメラ穴の内部に「カメラ」プレビュー的な薄い背景
      ctx.fillStyle = 'rgba(20, 20, 28, 0.9)';
      ctx.fill();
    } else {
      // 印刷カットガイド・カメラ穴実線（トンボ確認用）
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 0.8;
      ctx.setLineDash([4, 4]);
      
      // カメラ穴
      const cx = model.cameraCutout.offsetFromLeftMm;
      const cy = model.cameraCutout.offsetFromTopMm;
      const cw = model.cameraCutout.widthMm;
      const ch = model.cameraCutout.heightMm;
      const cr = model.cameraCutout.cornerRadiusMm || 0;
      
      ctx.beginPath();
      if (model.cameraCutout.shape === 'rounded-square' && cr > 0) {
        ctx.roundRect(cx, cy, cw, ch, cr);
      } else if (model.cameraCutout.shape === 'circle') {
        const r = cw / 2;
        ctx.arc(cx + r, cy + r, r, 0, Math.PI * 2);
      } else {
        ctx.rect(cx, cy, cw, ch);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // キャリブレーションモード時の補助枠線
    if (activeTab === 'calibration') {
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 1.0;
      ctx.setLineDash([2, 2]);
      
      // カード外周
      ctx.beginPath();
      ctx.roundRect(0, 0, cardW, cardH, model.cardCornerRadiusMm);
      ctx.stroke();
      
      // カメラ穴
      const cx = model.cameraCutout.offsetFromLeftMm;
      const cy = model.cameraCutout.offsetFromTopMm;
      const cw = model.cameraCutout.widthMm;
      const ch = model.cameraCutout.heightMm;
      const cr = model.cameraCutout.cornerRadiusMm || 0;
      ctx.beginPath();
      if (model.cameraCutout.shape === 'rounded-square' && cr > 0) {
        ctx.roundRect(cx, cy, cw, ch, cr);
      } else {
        ctx.rect(cx, cy, cw, ch);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
  };

  // HEIC・JPEG画像読み込み処理
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    let targetFile = file;

    // HEIC変換
    if (file.name.toLowerCase().endsWith('.heic') || file.type === 'image/heic') {
      try {
        const convertedBlob = await heic2any({
          blob: file,
          toType: 'image/jpeg',
          quality: 0.8
        });
        targetFile = new File([convertedBlob as Blob], file.name.replace(/\.heic$/i, '.jpg'), {
          type: 'image/jpeg'
        });
      } catch (err) {
        console.error('HEIC conversion failed:', err);
        alert('HEIC画像の変換に失敗しました。通常のJPEGまたはPNGをお試しください。');
        setIsLoading(false);
        return;
      }
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        setImage(img);
        setIsLoading(false);
        setStep(3); // 編集画面へ遷移
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(targetFile);
  };

  // タッチジェスチャー処理 (1本指ドラッグ、2本指ピンチ・回転)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (!image || step !== 3) return;
    const touches = e.touches;

    if (touches.length === 1) {
      touchState.current.isPinching = false;
      touchState.current.startX = touches[0].clientX;
      touchState.current.startY = touches[0].clientY;
      touchState.current.initialX = transform.x;
      touchState.current.initialY = transform.y;
    } else if (touches.length === 2) {
      touchState.current.isPinching = true;
      const t1 = touches[0];
      const t2 = touches[1];
      const dx = t2.clientX - t1.clientX;
      const dy = t2.clientY - t1.clientY;
      
      touchState.current.initialDistance = Math.sqrt(dx * dx + dy * dy);
      touchState.current.initialScale = transform.scale;
      touchState.current.initialAngle = Math.atan2(dy, dx) * (180 / Math.PI);
      touchState.current.initialRotation = transform.rotation;
      
      touchState.current.startX = (t1.clientX + t2.clientX) / 2;
      touchState.current.startY = (t1.clientY + t2.clientY) / 2;
      touchState.current.initialX = transform.x;
      touchState.current.initialY = transform.y;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!image || step !== 3) return;
    const touches = e.touches;

    if (touches.length === 1 && !touchState.current.isPinching) {
      // 1本指ドラッグ
      const dx = touches[0].clientX - touchState.current.startX;
      const dy = touches[0].clientY - touchState.current.startY;
      setTransform(prev => ({
        ...prev,
        x: touchState.current.initialX + dx,
        y: touchState.current.initialY + dy
      }));
    } else if (touches.length === 2 && touchState.current.isPinching) {
      // 2本指ピンチ＆回転
      const t1 = touches[0];
      const t2 = touches[1];
      const dx = t2.clientX - t1.clientX;
      const dy = t2.clientY - t1.clientY;
      
      const distance = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx) * (180 / Math.PI);

      // スケール
      const scaleRatio = distance / touchState.current.initialDistance;
      const newScale = Math.max(0.2, Math.min(8, touchState.current.initialScale * scaleRatio));

      // 回転
      const angleDiff = angle - touchState.current.initialAngle;
      const newRotation = (touchState.current.initialRotation + angleDiff + 360) % 360;

      // 平行移動（中心点の移動）
      const centerX = (t1.clientX + t2.clientX) / 2;
      const centerY = (t1.clientY + t2.clientY) / 2;
      const dragX = centerX - touchState.current.startX;
      const dragY = centerY - touchState.current.startY;

      setTransform(prev => ({
        ...prev,
        scale: newScale,
        rotation: newRotation,
        x: touchState.current.initialX + dragX,
        y: touchState.current.initialY + dragY
      }));
    }
  };

  // PCマウスドラッグ処理
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!image || step !== 3) return;
    isDragging.current = true;
    touchState.current.startX = e.clientX;
    touchState.current.startY = e.clientY;
    touchState.current.initialX = transform.x;
    touchState.current.initialY = transform.y;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging.current || step !== 3) return;
    const dx = e.clientX - touchState.current.startX;
    const dy = e.clientY - touchState.current.startY;
    setTransform(prev => ({
      ...prev,
      x: touchState.current.initialX + dx,
      y: touchState.current.initialY + dy
    }));
  };

  const handleMouseUp = () => {
    isDragging.current = false;
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!image || step !== 3) return;
    const zoomFactor = 1.05;
    const newScale = e.deltaY < 0 
      ? Math.min(8, transform.scale * zoomFactor) 
      : Math.max(0.2, transform.scale / zoomFactor);
    setTransform(prev => ({ ...prev, scale: newScale }));
  };

  // 高解像度（300dpi = 11.811 px/mm）のカード画像を生成
  const generateHighResCardUrl = (): string => {
    const dpr = 11.811;
    const cardW = model.cardDimensionsMm.width;
    const cardH = model.cardDimensionsMm.height;
    
    const printCanvas = document.createElement('canvas');
    printCanvas.width = cardW * dpr;
    printCanvas.height = cardH * dpr;
    
    const ctx = printCanvas.getContext('2d');
    if (!ctx) return '';
    
    ctx.save();
    ctx.scale(dpr, dpr);
    
    // 角丸クリップ
    ctx.beginPath();
    ctx.roundRect(0, 0, cardW, cardH, model.cardCornerRadiusMm);
    ctx.clip();

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cardW, cardH);

    // 画像描画
    if (image) {
      ctx.save();
      // フィルター適用
      let presetFilter = '';
      if (filters.preset === 'grayscale') presetFilter = 'grayscale(1)';
      if (filters.preset === 'sepia') presetFilter = 'sepia(1)';
      if (filters.preset === 'warm') presetFilter = 'sepia(0.3) saturate(1.2) hue-rotate(-10deg)';
      if (filters.preset === 'cool') presetFilter = 'saturate(0.9) hue-rotate(10deg)';
      
      ctx.filter = `brightness(${filters.brightness}) contrast(${filters.contrast}) saturate(${filters.saturate}) ${presetFilter}`.trim();
      
      ctx.translate(cardW / 2 + transform.x, cardH / 2 + transform.y);
      ctx.rotate((transform.rotation * Math.PI) / 180);
      ctx.scale(transform.scale, transform.scale);
      ctx.drawImage(image, -initDimensions.w / 2, -initDimensions.h / 2, initDimensions.w, initDimensions.h);
      ctx.restore();
    }

    // 枠線
    if (frame.widthMm > 0) {
      ctx.strokeStyle = frame.color;
      ctx.lineWidth = frame.widthMm * 2;
      ctx.beginPath();
      ctx.roundRect(0, 0, cardW, cardH, model.cardCornerRadiusMm);
      ctx.stroke();
    }
    
    ctx.restore();
    return printCanvas.toDataURL('image/png', 1.0);
  };

  // PDF の生成とダウンロード
  const downloadPDF = () => {
    const cardDataUrl = generateHighResCardUrl();
    if (!cardDataUrl) return;

    const paperW = paperSize === 'a4' ? 210 : 127;
    const paperH = paperSize === 'a4' ? 297 : 178;
    const format = paperSize === 'a4' ? 'a4' : [127, 178];

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: format
    });

    const cardW = model.cardDimensionsMm.width;
    const cardH = model.cardDimensionsMm.height;
    const x = (paperW - cardW) / 2;
    const y = (paperH - cardH) / 2;

    // 1. カード画像を配置
    pdf.addImage(cardDataUrl, 'PNG', x, y, cardW, cardH);

    // 2. トンボ（カットガイド線）
    pdf.setDrawColor(180, 180, 180);
    pdf.setLineWidth(0.25);
    
    const offset = 2.0;
    const lineLen = 5.0;

    // 左上トンボ
    pdf.line(x - offset, y, x - offset - lineLen, y);
    pdf.line(x, y - offset, x, y - offset - lineLen);
    
    // 右上トンボ
    pdf.line(x + cardW + offset, y, x + cardW + offset + lineLen, y);
    pdf.line(x + cardW, y - offset, x + cardW, y - offset - lineLen);
    
    // 左下トンボ
    pdf.line(x - offset, y + cardH, x - offset - lineLen, y + cardH);
    pdf.line(x, y + cardH + offset, x, y + cardH + offset + lineLen);
    
    // 右下トンボ
    pdf.line(x + cardW + offset, y + cardH, x + cardW + offset + lineLen, y + cardH);
    pdf.line(x + cardW, y + cardH + offset, x + cardW, y + cardH + offset + lineLen);

    // 3. カメラ切り抜き線の描画（薄いグレーの破線）
    const cx = x + model.cameraCutout.offsetFromLeftMm;
    const cy = y + model.cameraCutout.offsetFromTopMm;
    const cw = model.cameraCutout.widthMm;
    const ch = model.cameraCutout.heightMm;
    const cr = model.cameraCutout.cornerRadiusMm || 0;

    pdf.setDrawColor(200, 200, 200);
    pdf.setLineDashPattern([1.5, 1.5], 0);
    
    if (model.cameraCutout.shape === 'rounded-square' && cr > 0) {
      pdf.roundedRect(cx, cy, cw, ch, cr, cr, 'S');
    } else if (model.cameraCutout.shape === 'circle') {
      const r = cw / 2;
      pdf.ellipse(cx + r, cy + r, r, r, 'S');
    } else {
      pdf.rect(cx, cy, cw, ch, 'S');
    }
    
    // 4. テキストラベル
    pdf.setLineDashPattern([], 0);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(150, 150, 150);
    pdf.text(`Phone Model: ${model.name} | Card Size: ${cardW.toFixed(1)} x ${cardH.toFixed(1)} mm`, x, y + cardH + 8);
    pdf.text(`Smartphone Case Insert Template (${paperSize.toUpperCase()})`, x, y - 4);

    pdf.save(`phone-case-${model.id}-${paperSize}.pdf`);
  };

  // PNGのダウンロード
  const downloadPNG = () => {
    const cardDataUrl = generateHighResCardUrl();
    if (!cardDataUrl) return;

    const link = document.createElement('a');
    link.download = `phone-case-${model.id}.png`;
    link.href = cardDataUrl;
    link.click();
  };

  const handleCalibrationChange = (field: string, value: number) => {
    const updated = { ...model };
    if (field === 'cardWidth') {
      updated.cardDimensionsMm.width = value;
    } else if (field === 'cardHeight') {
      updated.cardDimensionsMm.height = value;
    } else if (field === 'cardCorner') {
      updated.cardCornerRadiusMm = value;
    } else if (field === 'cameraX') {
      updated.cameraCutout.offsetFromLeftMm = value;
    } else if (field === 'cameraY') {
      updated.cameraCutout.offsetFromTopMm = value;
    } else if (field === 'cameraW') {
      updated.cameraCutout.widthMm = value;
      // 円形の場合は高さも同じにする
      if (updated.cameraCutout.shape === 'circle') {
        updated.cameraCutout.heightMm = value;
      }
    } else if (field === 'cameraH') {
      updated.cameraCutout.heightMm = value;
    } else if (field === 'cameraCorner') {
      updated.cameraCutout.cornerRadiusMm = value;
    }
    updateModel(updated);
  };

  return (
    <div className="min-h-screen flex flex-col pb-safe">
      {/* ヘッダー */}
      <header className="glass px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-primary to-secondary flex items-center justify-center shadow-primary">
            <Smartphone className="w-5 h-5 text-white" />
          </div>
          <span className="font-bold text-lg tracking-wide bg-gradient-to-r from-white to-text-secondary bg-clip-text text-transparent">
            CaseCraft
          </span>
        </div>
        {step === 3 && (
          <button 
            onClick={() => {
              if(confirm('デザインが破棄されますがよろしいですか？')) {
                setImage(null);
                setStep(1);
              }
            }}
            className="text-sm font-medium text-text-secondary hover:text-white px-3 py-1.5 rounded-lg border border-border-color hover:bg-white/5 transition-all"
          >
            やり直す
          </button>
        )}
      </header>

      {/* メインコンテンツ */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 max-w-md mx-auto w-full">
        {step === 1 && (
          <div className="w-full space-y-6 animate-slide-up">
            {/* イントロ */}
            <div className="text-center space-y-2 py-4">
              <h1 className="text-2xl font-bold tracking-tight">スマホ背面カード作成</h1>
              <p className="text-sm text-text-secondary">
                透明スマホケースに挟む写真をぴったりサイズで印刷・作成します。
              </p>
            </div>

            {/* 機種設定カード */}
            <div className="glass p-5 rounded-2xl space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                  1. 機種を選択
                </label>
                <div className="relative">
                  <select 
                    value={model.id}
                    onChange={(e) => changeModel(e.target.value)}
                    className="w-full bg-black/40 border border-border-color rounded-xl px-4 py-3 text-white appearance-none focus:outline-none focus:border-primary transition-all font-medium"
                  >
                    {modelsList.map(m => (
                      <option key={m.id} value={m.id} className="bg-bg-main text-white">
                        {m.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-4 top-3.5 w-5 h-5 text-text-secondary pointer-events-none" />
                </div>
              </div>

              {/* キャリブレーション折りたたみ */}
              <div className="border-t border-border-color/60 pt-3">
                <button
                  onClick={() => setShowCalibration(!showCalibration)}
                  className="w-full flex items-center justify-between py-2 text-sm font-medium text-text-secondary hover:text-white transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-primary" />
                    サイズ微調整 (キャリブレーション)
                  </span>
                  {showCalibration ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {showCalibration && (
                  <div className="space-y-4 mt-3 pt-3 border-t border-border-color/30 animate-slide-up">
                    <div className="bg-primary/5 border border-primary/10 p-3 rounded-xl flex gap-2 text-xs text-text-secondary leading-relaxed">
                      <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>
                        手元にあるクリアケースに合わせて、外寸やカメラ穴の位置・サイズを0.1mm単位で微調整できます。調整値はブラウザに自動保存されます。
                      </span>
                    </div>

                    {/* カードサイズ調整 */}
                    <div className="space-y-3">
                      <h4 className="text-xs font-bold text-white uppercase">カードサイズ (外寸)</h4>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <span className="text-xs text-text-secondary">幅 (Width): {model.cardDimensionsMm.width.toFixed(1)} mm</span>
                          <input 
                            type="range" min="50" max="100" step="0.5"
                            value={model.cardDimensionsMm.width}
                            onChange={(e) => handleCalibrationChange('cardWidth', parseFloat(e.target.value))}
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-xs text-text-secondary">高さ (Height): {model.cardDimensionsMm.height.toFixed(1)} mm</span>
                          <input 
                            type="range" min="100" max="200" step="0.5"
                            value={model.cardDimensionsMm.height}
                            onChange={(e) => handleCalibrationChange('cardHeight', parseFloat(e.target.value))}
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <span className="text-xs text-text-secondary">角丸半径 (Corner Radius): {model.cardCornerRadiusMm.toFixed(1)} mm</span>
                        <input 
                          type="range" min="0" max="20" step="0.5"
                          value={model.cardCornerRadiusMm}
                          onChange={(e) => handleCalibrationChange('cardCorner', parseFloat(e.target.value))}
                        />
                      </div>
                    </div>

                    {/* カメラ穴サイズ・位置調整 */}
                    <div className="space-y-3 pt-2 border-t border-border-color/30">
                      <h4 className="text-xs font-bold text-white uppercase">カメラ穴 (位置・サイズ)</h4>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <span className="text-xs text-text-secondary">左余白 (X): {model.cameraCutout.offsetFromLeftMm.toFixed(1)} mm</span>
                          <input 
                            type="range" min="0" max="50" step="0.5"
                            value={model.cameraCutout.offsetFromLeftMm}
                            onChange={(e) => handleCalibrationChange('cameraX', parseFloat(e.target.value))}
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-xs text-text-secondary">上余白 (Y): {model.cameraCutout.offsetFromTopMm.toFixed(1)} mm</span>
                          <input 
                            type="range" min="0" max="50" step="0.5"
                            value={model.cameraCutout.offsetFromTopMm}
                            onChange={(e) => handleCalibrationChange('cameraY', parseFloat(e.target.value))}
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-xs text-text-secondary">穴の幅: {model.cameraCutout.widthMm.toFixed(1)} mm</span>
                          <input 
                            type="range" min="10" max="60" step="0.5"
                            value={model.cameraCutout.widthMm}
                            onChange={(e) => handleCalibrationChange('cameraW', parseFloat(e.target.value))}
                          />
                        </div>
                        {model.cameraCutout.shape !== 'circle' && (
                          <div className="space-y-1">
                            <span className="text-xs text-text-secondary">穴の高さ: {model.cameraCutout.heightMm.toFixed(1)} mm</span>
                            <input 
                              type="range" min="10" max="60" step="0.5"
                              value={model.cameraCutout.heightMm}
                              onChange={(e) => handleCalibrationChange('cameraH', parseFloat(e.target.value))}
                            />
                          </div>
                        )}
                      </div>
                      
                      {model.cameraCutout.shape === 'rounded-square' && (
                        <div className="space-y-1">
                          <span className="text-xs text-text-secondary">穴の角丸: {model.cameraCutout.cornerRadiusMm?.toFixed(1) || 0} mm</span>
                          <input 
                            type="range" min="0" max="15" step="0.5"
                            value={model.cameraCutout.cornerRadiusMm || 0}
                            onChange={(e) => handleCalibrationChange('cameraCorner', parseFloat(e.target.value))}
                          />
                        </div>
                      )}
                    </div>

                    {/* リセットボタン */}
                    <button
                      onClick={resetModel}
                      className="w-full flex items-center justify-center gap-2 py-2 text-xs font-semibold text-danger border border-danger/20 hover:bg-danger/5 rounded-xl transition-all"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      寸法設定をデフォルトに戻す
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* アップロードカード */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider px-1">
                2. 画像をアップロード
              </span>
              <div 
                onClick={() => fileInputRef.current?.click()}
                className="glass border-2 border-dashed border-border-color hover:border-primary/50 p-8 rounded-2xl flex flex-col items-center justify-center gap-4 cursor-pointer group transition-all duration-300"
              >
                <input 
                  type="file" 
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept="image/*,.heic" 
                  className="hidden" 
                />
                
                {isLoading ? (
                  <div className="flex flex-col items-center gap-2 text-primary">
                    <RefreshCw className="w-10 h-10 animate-spin" />
                    <span className="text-sm font-medium">画像をロード中...</span>
                  </div>
                ) : (
                  <>
                    <div className="w-14 h-14 rounded-full bg-white/5 flex items-center justify-center group-hover:bg-primary/10 group-hover:scale-110 transition-all duration-300">
                      <Upload className="w-7 h-7 text-text-secondary group-hover:text-primary transition-all" />
                    </div>
                    <div className="text-center space-y-1">
                      <span className="block text-sm font-semibold text-white">画像を選択してスタート</span>
                      <span className="block text-xs text-text-muted">JPEG / PNG / HEIC に対応</span>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 編集画面 */}
        {step === 3 && (
          <div className="w-full flex flex-col items-center gap-5 animate-slide-up">
            {/* プレビュー切り替えトグル */}
            <div className="flex bg-black/40 border border-border-color p-1 rounded-xl w-fit">
              <button 
                onClick={() => setPreviewMode('mockup')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${previewMode === 'mockup' ? 'bg-primary text-white shadow-sm' : 'text-text-secondary hover:text-white'}`}
              >
                <Eye className="w-3.5 h-3.5" />
                ケース装着
              </button>
              <button 
                onClick={() => setPreviewMode('print')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${previewMode === 'print' ? 'bg-primary text-white shadow-sm' : 'text-text-secondary hover:text-white'}`}
              >
                <Scissors className="w-3.5 h-3.5" />
                切り抜き線
              </button>
            </div>

            {/* Canvas エディタ表示部 */}
            <div 
              className="relative rounded-3xl overflow-hidden glass shadow-lg flex items-center justify-center select-none cursor-move p-2 border border-white/5"
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onWheel={handleWheel}
              style={{ touchAction: 'none' }}
            >
              <canvas ref={canvasRef} className="rounded-2xl" />
            </div>

            <p className="text-[11px] text-text-muted flex items-center gap-1">
              <span>💡</span> スマホならピンチ/ドラッグ、PCならドラッグ/ホイールで位置や拡大率を調整可能
            </p>

            {/* 操作パネル（タブ） */}
            <div className="w-full glass rounded-2xl overflow-hidden border border-border-color">
              {/* タブヘッダー */}
              <div className="flex border-b border-border-color/60 bg-black/20 text-xs font-semibold">
                <button 
                  onClick={() => setActiveTab('transform')}
                  className={`flex-1 py-3 flex flex-col items-center gap-1 border-b-2 transition-all ${activeTab === 'transform' ? 'border-primary text-white bg-white/5' : 'border-transparent text-text-secondary hover:text-white'}`}
                >
                  <RotateCw className="w-4 h-4" />
                  配置・回転
                </button>
                <button 
                  onClick={() => setActiveTab('filters')}
                  className={`flex-1 py-3 flex flex-col items-center gap-1 border-b-2 transition-all ${activeTab === 'filters' ? 'border-primary text-white bg-white/5' : 'border-transparent text-text-secondary hover:text-white'}`}
                >
                  <Sliders className="w-4 h-4" />
                  フィルター
                </button>
                <button 
                  onClick={() => setActiveTab('frame')}
                  className={`flex-1 py-3 flex flex-col items-center gap-1 border-b-2 transition-all ${activeTab === 'frame' ? 'border-primary text-white bg-white/5' : 'border-transparent text-text-secondary hover:text-white'}`}
                >
                  <Palette className="w-4 h-4" />
                  フレーム
                </button>
                <button 
                  onClick={() => setActiveTab('calibration')}
                  className={`flex-1 py-3 flex flex-col items-center gap-1 border-b-2 transition-all ${activeTab === 'calibration' ? 'border-primary text-white bg-white/5' : 'border-transparent text-text-secondary hover:text-white'}`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  寸法微調整
                </button>
              </div>

              {/* タブコンテンツ */}
              <div className="p-4 bg-black/10 min-h-[160px] flex flex-col justify-center">
                {activeTab === 'transform' && (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-text-secondary">
                        <span>拡大縮小 (Zoom)</span>
                        <span className="font-semibold text-white">{Math.round(transform.scale * 100)}%</span>
                      </div>
                      <input 
                        type="range" min="0.2" max="5.0" step="0.05"
                        value={transform.scale}
                        onChange={(e) => setTransform(prev => ({ ...prev, scale: parseFloat(e.target.value) }))}
                      />
                    </div>
                    
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-text-secondary">
                        <span>回転 (Rotation)</span>
                        <span className="font-semibold text-white">{Math.round(transform.rotation)}°</span>
                      </div>
                      <input 
                        type="range" min="0" max="360" step="1"
                        value={transform.rotation}
                        onChange={(e) => setTransform(prev => ({ ...prev, rotation: parseInt(e.target.value) }))}
                      />
                    </div>

                    <div className="flex gap-2 pt-1">
                      <button 
                        onClick={() => setTransform(prev => ({ ...prev, rotation: (prev.rotation + 90) % 360 }))}
                        className="flex-1 py-2 bg-white/5 border border-border-color rounded-xl text-xs font-semibold hover:bg-white/10 transition-colors flex items-center justify-center gap-1"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        90°回転
                      </button>
                      <button 
                        onClick={() => setTransform({ x: 0, y: 0, scale: 1.0, rotation: 0 })}
                        className="flex-1 py-2 bg-white/5 border border-border-color rounded-xl text-xs font-semibold hover:bg-white/10 transition-colors flex items-center justify-center gap-1 text-text-secondary hover:text-white"
                      >
                        配置をリセット
                      </button>
                    </div>
                  </div>
                )}

                {activeTab === 'filters' && (
                  <div className="space-y-4">
                    {/* プリセットフィルター */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-text-secondary uppercase">クイックフィルター</span>
                      <div className="grid grid-cols-5 gap-1.5">
                        {[
                          { id: 'none', label: '標準' },
                          { id: 'grayscale', label: 'モノクロ' },
                          { id: 'sepia', label: 'セピア' },
                          { id: 'warm', label: '暖色' },
                          { id: 'cool', label: '寒色' }
                        ].map(f => (
                          <button
                            key={f.id}
                            onClick={() => setFilters(prev => ({ ...prev, preset: f.id as any }))}
                            className={`py-1.5 rounded-lg text-xs font-semibold transition-all border ${filters.preset === f.id ? 'bg-primary text-white border-primary shadow-sm' : 'bg-white/5 text-text-secondary border-border-color hover:bg-white/10'}`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 詳細スライダー */}
                    <div className="grid grid-cols-3 gap-3 pt-2">
                      <div className="space-y-0.5">
                        <span className="text-[11px] text-text-secondary block text-center">明るさ: {Math.round(filters.brightness * 100)}%</span>
                        <input 
                          type="range" min="0.5" max="1.5" step="0.05"
                          value={filters.brightness}
                          onChange={(e) => setFilters(prev => ({ ...prev, brightness: parseFloat(e.target.value) }))}
                          className="h-1"
                        />
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-[11px] text-text-secondary block text-center">コントラスト: {Math.round(filters.contrast * 100)}%</span>
                        <input 
                          type="range" min="0.5" max="1.5" step="0.05"
                          value={filters.contrast}
                          onChange={(e) => setFilters(prev => ({ ...prev, contrast: parseFloat(e.target.value) }))}
                          className="h-1"
                        />
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-[11px] text-text-secondary block text-center">彩度: {Math.round(filters.saturate * 100)}%</span>
                        <input 
                          type="range" min="0.0" max="2.0" step="0.05"
                          value={filters.saturate}
                          onChange={(e) => setFilters(prev => ({ ...prev, saturate: parseFloat(e.target.value) }))}
                          className="h-1"
                        />
                      </div>
                    </div>
                    
                    <button
                      onClick={() => setFilters({ brightness: 1.0, contrast: 1.0, saturate: 1.0, preset: 'none' })}
                      className="w-full py-1.5 bg-white/5 border border-border-color rounded-xl text-xs font-semibold hover:bg-white/10 transition-colors text-text-secondary"
                    >
                      補正をリセット
                    </button>
                  </div>
                )}

                {activeTab === 'frame' && (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-text-secondary">
                        <span>枠線の太さ (Border Width)</span>
                        <span className="font-semibold text-white">{frame.widthMm.toFixed(1)} mm</span>
                      </div>
                      <input 
                        type="range" min="0" max="10" step="0.5"
                        value={frame.widthMm}
                        onChange={(e) => setFrame(prev => ({ ...prev, widthMm: parseFloat(e.target.value) }))}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-text-secondary uppercase">枠線の色 (Color)</span>
                      <div className="grid grid-cols-6 gap-2">
                        {PRESET_COLORS.map(c => (
                          <button
                            key={c}
                            onClick={() => setFrame(prev => ({ ...prev, color: c }))}
                            className={`aspect-square rounded-lg border-2 transition-all ${frame.color === c ? 'border-primary scale-110 shadow-primary' : 'border-transparent hover:scale-105'}`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'calibration' && (
                  <div className="space-y-3">
                    <div className="bg-emerald-500/5 border border-emerald-500/10 p-2.5 rounded-xl text-[11px] text-text-secondary flex gap-2">
                      <span className="text-emerald-500 font-bold shrink-0">✔</span>
                      <span>画面上に緑の点線でカメラ穴・外枠のガイドが表示されています。ケース実寸に合わせて微調整してください。</span>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-text-secondary block mb-0.5">カード幅: {model.cardDimensionsMm.width.toFixed(1)}mm</span>
                        <input 
                          type="range" min="50" max="100" step="0.5"
                          value={model.cardDimensionsMm.width}
                          onChange={(e) => handleCalibrationChange('cardWidth', parseFloat(e.target.value))}
                        />
                      </div>
                      <div>
                        <span className="text-text-secondary block mb-0.5">カード高: {model.cardDimensionsMm.height.toFixed(1)}mm</span>
                        <input 
                          type="range" min="100" max="200" step="0.5"
                          value={model.cardDimensionsMm.height}
                          onChange={(e) => handleCalibrationChange('cardHeight', parseFloat(e.target.value))}
                        />
                      </div>
                      <div>
                        <span className="text-text-secondary block mb-0.5">カメラ位置X: {model.cameraCutout.offsetFromLeftMm.toFixed(1)}mm</span>
                        <input 
                          type="range" min="0" max="30" step="0.5"
                          value={model.cameraCutout.offsetFromLeftMm}
                          onChange={(e) => handleCalibrationChange('cameraX', parseFloat(e.target.value))}
                        />
                      </div>
                      <div>
                        <span className="text-text-secondary block mb-0.5">カメラ位置Y: {model.cameraCutout.offsetFromTopMm.toFixed(1)}mm</span>
                        <input 
                          type="range" min="0" max="30" step="0.5"
                          value={model.cameraCutout.offsetFromTopMm}
                          onChange={(e) => handleCalibrationChange('cameraY', parseFloat(e.target.value))}
                        />
                      </div>
                    </div>
                    <button 
                      onClick={resetModel}
                      className="w-full py-1.5 border border-danger/20 text-danger text-[11px] font-semibold rounded-xl hover:bg-danger/5 transition-colors"
                    >
                      寸法をデフォルトに戻す
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* 次のステップへ */}
            <button 
              onClick={() => setStep(4)}
              className="w-full py-3 bg-gradient-to-r from-primary to-secondary hover:brightness-110 active:scale-[0.98] text-white font-bold rounded-xl transition-all shadow-primary flex items-center justify-center gap-2"
            >
              編集完了・出力に進む
            </button>
          </div>
        )}

        {/* 出力・ダウンロード画面 */}
        {step === 4 && (
          <div className="w-full space-y-6 animate-slide-up">
            <div className="text-center space-y-2 py-2">
              <h2 className="text-xl font-bold tracking-tight">印刷用ファイル出力</h2>
              <p className="text-sm text-text-secondary">用紙に合わせて実寸で高精度に出力します。</p>
            </div>

            {/* 用紙サイズトグル */}
            <div className="glass p-4 rounded-2xl space-y-4">
              <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider block">
                1. 印刷する用紙サイズを選択
              </span>
              <div className="grid grid-cols-2 gap-3">
                <button 
                  onClick={() => setPaperSize('a4')}
                  className={`p-4 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-all ${paperSize === 'a4' ? 'bg-primary/10 border-primary text-white' : 'bg-white/5 border-border-color text-text-secondary hover:text-white'}`}
                >
                  <span className="font-bold text-sm">A4 用紙</span>
                  <span className="text-[10px] opacity-80">自宅プリンター向け (トンボ付き)</span>
                </button>
                <button 
                  onClick={() => setPaperSize('2l')}
                  className={`p-4 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-all ${paperSize === '2l' ? 'bg-primary/10 border-primary text-white' : 'bg-white/5 border-border-color text-text-secondary hover:text-white'}`}
                >
                  <span className="font-bold text-sm">2L 判写真</span>
                  <span className="text-[10px] opacity-80">コンビニ印刷向け</span>
                </button>
              </div>
            </div>

            {/* ダウンロードエリア */}
            <div className="glass p-5 rounded-2xl space-y-4 text-center">
              <div className="aspect-[4/3] bg-black/40 rounded-xl flex flex-col items-center justify-center gap-2 border border-border-color p-4">
                <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center text-primary">
                  <Smartphone className="w-6 h-6" />
                </div>
                <div className="text-xs font-semibold text-white">{model.name}</div>
                <div className="text-[10px] text-text-secondary">
                  カード実寸: {model.cardDimensionsMm.width.toFixed(1)} x {model.cardDimensionsMm.height.toFixed(1)} mm
                </div>
                <div className="text-[10px] text-text-secondary">
                  出力用紙: {paperSize === 'a4' ? 'A4サイズ (210 x 297mm)' : '2L判サイズ (127 x 178mm)'}
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <button 
                  onClick={downloadPDF}
                  className="w-full py-3 bg-gradient-to-r from-primary to-secondary hover:brightness-110 active:scale-[0.98] text-white font-bold rounded-xl transition-all shadow-primary flex items-center justify-center gap-2"
                >
                  <FileDown className="w-5 h-5" />
                  印刷用 PDF をダウンロード (推奨)
                </button>
                <button 
                  onClick={downloadPNG}
                  className="w-full py-3 bg-white/5 border border-border-color hover:bg-white/10 text-white font-semibold rounded-xl transition-all flex items-center justify-center gap-2"
                >
                  <Download className="w-5 h-5" />
                  カード画像 (PNG) を保存
                </button>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <button 
                onClick={() => setStep(3)}
                className="w-full py-2.5 bg-white/5 hover:bg-white/10 text-text-secondary hover:text-white font-semibold rounded-xl transition-all text-xs"
              >
                ← 編集画面に戻る
              </button>
            </div>
          </div>
        )}
      </main>

      {/* フッター */}
      <footer className="py-4 text-center border-t border-border-color/30 text-[11px] text-text-muted mt-auto">
        CaseCraft © v1.0.0 (Client-side Only)
      </footer>
    </div>
  );
}
