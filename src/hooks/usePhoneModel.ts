import { useState } from 'react';
import { DEFAULT_MODELS, getCustomModels, saveCustomModel } from '../data/models';
import type { PhoneModel } from '../data/models';

export function usePhoneModel(initialModelId: string = 'iphone12pro') {
  const [selectedId, setSelectedId] = useState<string>(initialModelId);
  const [model, setModel] = useState<PhoneModel>(() => {
    const customModels = getCustomModels();
    const custom = customModels.find(m => m.id === initialModelId);
    if (custom) return custom;
    const def = DEFAULT_MODELS.find(m => m.id === initialModelId);
    return def || DEFAULT_MODELS[0];
  });

  const changeModel = (id: string) => {
    setSelectedId(id);
    const customModels = getCustomModels();
    const custom = customModels.find(m => m.id === id);
    if (custom) {
      setModel(custom);
    } else {
      const def = DEFAULT_MODELS.find(m => m.id === id);
      if (def) setModel(def);
    }
  };

  const updateModel = (updated: PhoneModel) => {
    setModel(updated);
    saveCustomModel(updated);
  };

  const resetModel = () => {
    const def = DEFAULT_MODELS.find(m => m.id === selectedId);
    if (def) {
      const STORAGE_KEY = 'phone-case-craft-custom-models';
      const customModels = getCustomModels().filter(m => m.id !== selectedId);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(customModels));
      setModel(def);
    }
  };

  return {
    model,
    changeModel,
    updateModel,
    resetModel,
    modelsList: DEFAULT_MODELS,
  };
}
