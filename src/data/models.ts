export interface CameraCutout {
  shape: 'rounded-square' | 'circle';
  offsetFromTopMm: number;
  offsetFromLeftMm: number;
  widthMm: number;
  heightMm: number;
  cornerRadiusMm?: number;
}

export interface PhoneModel {
  id: string;
  name: string;
  bodyDimensionsMm: {
    height: number;
    width: number;
    depth: number;
  };
  cardDimensionsMm: {
    height: number;
    width: number;
  };
  cardCornerRadiusMm: number;
  cameraCutout: CameraCutout;
  notes?: string;
}

export const DEFAULT_MODELS: PhoneModel[] = [
  {
    id: 'iphone12pro',
    name: 'iPhone 12 Pro',
    bodyDimensionsMm: { height: 146.7, width: 71.5, depth: 7.4 },
    // 初期設定値は実寸クリアケースに合わせた少し小さめのサイズ
    cardDimensionsMm: { height: 143.7, width: 68.5 },
    cardCornerRadiusMm: 8.0,
    cameraCutout: {
      shape: 'rounded-square',
      offsetFromTopMm: 6.5,
      offsetFromLeftMm: 6.5,
      widthMm: 31.5,
      heightMm: 31.5,
      cornerRadiusMm: 6.0
    },
    notes: "iPhone 12 Pro (本体サイズ 146.7 x 71.5mm)"
  }
];

// ローカルストレージキー
const STORAGE_KEY = 'phone-case-craft-custom-models';

export function getCustomModels(): PhoneModel[] {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    return data ? JSON.parse(data) : [];
  } catch (e) {
    console.error('Failed to load custom models', e);
    return [];
  }
}

export function saveCustomModel(model: PhoneModel) {
  try {
    const customModels = getCustomModels();
    const index = customModels.findIndex(m => m.id === model.id);
    if (index >= 0) {
      customModels[index] = model;
    } else {
      customModels.push(model);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(customModels));
  } catch (e) {
    console.error('Failed to save custom model', e);
  }
}
