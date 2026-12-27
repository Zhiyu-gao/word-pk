import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, CheckCircle2, Loader2, RotateCcw, Upload } from 'lucide-react';
import { mistakeApi, ocrApi, vocabBookApi } from '../services/api';
import type { OcrWordItem } from '../types';
import { getErrorResponseData } from '../services/errors';

interface HandwritingImportProps {
  /** mistakes：导入「我的错题本」；vocab：导入指定的词汇本 */
  mode: 'mistakes' | 'vocab';
  bookId?: number;
  bookName?: string;
  onImported: () => void | Promise<void>;
}

interface EditableItem {
  key: string;
  word: string;
  meaning: string;
  phonetic?: string | null;
  levelName: string;
  inDictionary: boolean;
  correctedFrom?: string | null;
  recognizedMeaning?: string | null;
  checked: boolean;
}

const MAX_SIZE_MB = 12;

/** 把后端返回的识别结果转成可编辑行 */
const toEditable = (words: OcrWordItem[]): EditableItem[] => words.map((item, index) => ({
  key: `${index}-${item.word}`,
  word: item.word,
  meaning: (item.meaning || item.recognized_meaning || '').trim(),
  phonetic: item.phonetic,
  levelName: item.level_name,
  inDictionary: item.in_dictionary,
  correctedFrom: item.corrected_from,
  recognizedMeaning: item.recognized_meaning,
  checked: true,
}));

const HandwritingImport: React.FC<HandwritingImportProps> = ({ mode, bookId, bookName, onImported }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [modelName, setModelName] = useState('');
  const [phase, setPhase] = useState<'idle' | 'recognizing' | 'review'>('idle');
  const [previewUrl, setPreviewUrl] = useState('');
  const [items, setItems] = useState<EditableItem[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [doneNote, setDoneNote] = useState('');
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    let alive = true;
    ocrApi.status()
      .then((res) => {
        if (!alive || !res?.data) return;
        setOnline(!!res.data.online);
        setModelName(res.data.model || '');
      })
      .catch(() => { if (alive) setOnline(false); });
    return () => { alive = false; };
  }, []);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const reset = useCallback(() => {
    setPhase('idle');
    setItems([]);
    setError('');
    setSummary('');
    setElapsedMs(0);
    setDoneNote('');
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return '';
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const handleFile = useCallback(async (file: File | null | undefined) => {
    if (!file) return;
    setError('');
    setDoneNote('');
    if (!file.type.startsWith('image/')) {
      setError('请选择图片文件（JPG / PNG / WebP）');
      return;
    }
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      setError(`图片太大了（${(file.size / 1024 / 1024).toFixed(1)}MB），请压缩到 ${MAX_SIZE_MB}MB 以内`);
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    setItems([]);
    setSummary('');
    setPhase('recognizing');
    try {
      const response = await ocrApi.recognize(file);
      if (response.success) {
        setItems(toEditable(response.data.words));
        setElapsedMs(response.data.elapsed_ms);
        setSummary(response.message || `识别到 ${response.data.count} 个单词`);
        if (!response.data.words.length) {
          setError('没有从这张图里识别出英文单词，换一张更清晰、正对纸面的照片试试');
        }
      } else {
        setError('识别失败，请重试');
      }
      setPhase('review');
    } catch (err) {
      setPhase('idle');
      setError(getErrorResponseData(err).detail || '识别失败，请检查识别模型服务是否启动');
    }
  }, [previewUrl]);

  const updateItem = (key: string, patch: Partial<EditableItem>) => {
    setItems((list) => list.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const checkedItems = items.filter((item) => item.checked && item.word.trim());

  const handleImport = async () => {
    if (importing) return;
    if (!checkedItems.length) {
      setError('请至少勾选一个要导入的单词');
      return;
    }
    const missing = checkedItems.find((item) => !item.meaning.trim() && !item.inDictionary);
    if (missing) {
      setError(`「${missing.word}」不在词库中，需要补上中文释义`);
      return;
    }
    if (mode === 'vocab' && !bookId) {
      setError('请先创建或选择一个词汇本');
      return;
    }
    setImporting(true);
    setError('');
    try {
      if (mode === 'mistakes') {
        const text = checkedItems
          .map((item) => `${item.word.trim()},${item.meaning.replace(/\s+/g, ' ').trim()}`)
          .join('\n');
        const imported = await mistakeApi.importText(text, 'ocr');
        if (imported.success) {
          const failed = imported.data.failed.length;
          setDoneNote(`已从手写识别导入 ${imported.data.added} 个错词${failed ? `，${failed} 个失败` : ''}`);
          await onImported();
          setItems([]);
          setPhase('idle');
          setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return ''; });
        }
      } else {
        let ok = 0;
        const failures: string[] = [];
        for (const item of checkedItems) {
          try {
            await vocabBookApi.addWord(bookId as number, {
              word: item.word.trim(),
              meaning: item.meaning.trim() || '（待补充释义）',
              phonetic: item.phonetic || undefined,
            });
            ok += 1;
          } catch (err) {
            failures.push(`${item.word}：${getErrorResponseData(err).detail || '失败'}`);
          }
        }
        setDoneNote(`已向「${bookName || '词汇本'}」导入 ${ok} 个单词${failures.length ? `，${failures.length} 个失败` : ''}`);
        await onImported();
        setItems([]);
        setPhase('idle');
        setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return ''; });
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '导入失败，请重试');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="p-4 rounded-xl bg-primary-50/70 border border-primary-100 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="text-sm font-semibold text-gray-800">📷 手写本拍照识别</div>
          <p className="text-xs text-gray-600 mt-1">
            把手抄的错题本 / 生词本拍下来上传，本地 Qwen3.5-4B 多模态视觉模型会认出里面的英文单词，再按 5000 词词库自动纠错；
            确认后{mode === 'mistakes' ? '一键导入错题本' : `加入「${bookName || '当前词汇本'}」`}，照片只在内存里处理、不保存。
          </p>
        </div>
        <span className={`text-[11px] px-2 py-1 rounded-full whitespace-nowrap ${online ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-600'}`}>
          {online === null ? '模型检测中...' : online ? `视觉模型在线${modelName ? ` · ${modelName.split('/').pop()}` : ''}` : '视觉模型未启动'}
        </span>
      </div>

      {error && (
        <div className="text-sm text-red-600 bg-red-50 rounded-lg p-2 flex items-start gap-2">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {doneNote && (
        <div className="text-sm text-green-700 bg-green-50 rounded-lg p-2 flex items-start gap-2">
          <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          <span>{doneNote}</span>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => { handleFile(e.target.files?.[0] || null); e.target.value = ''; }}
      />

      {phase === 'idle' && (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFile(e.dataTransfer.files?.[0]);
          }}
          className={`cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
            dragOver ? 'border-primary-500 bg-primary-50' : 'border-primary-200 bg-white hover:border-primary-400'
          } ${online === false ? 'opacity-70' : ''}`}
        >
          <Camera size={26} className="mx-auto text-primary-500 mb-2" />
          <div className="text-sm font-semibold text-gray-700">点击选择照片，或把照片拖到这里</div>
          <div className="text-xs text-gray-500 mt-1">支持 JPG / PNG / WebP，单张 ≤ {MAX_SIZE_MB}MB；尽量正对纸面、光线充足</div>
        </div>
      )}

      {phase === 'recognizing' && (
        <div className="rounded-xl bg-white border border-primary-100 p-5 text-center">
          {previewUrl && (
            <img src={previewUrl} alt="手写本预览" className="max-h-56 mx-auto rounded-lg shadow-sm mb-3 object-contain" />
          )}
          <div className="flex items-center justify-center gap-2 text-primary-600 font-semibold">
            <Loader2 size={18} className="animate-spin" /> 正在识别手写单词（本地视觉模型，约 3-8 秒）...
          </div>
          <div className="text-xs text-gray-500 mt-1">正在读图 → 提取英文单词 → 词库纠错</div>
        </div>
      )}

      {phase === 'review' && (
        <div className="rounded-xl bg-white border border-primary-100 p-4 space-y-3">
          <div className="flex items-start gap-3">
            {previewUrl && (
              <img src={previewUrl} alt="手写本预览" className="w-28 h-28 object-cover rounded-lg border border-gray-100 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-gray-800">{summary || `识别到 ${items.length} 个单词`}</div>
              <div className="text-xs text-gray-500 mt-1">
                用时 {(elapsedMs / 1000).toFixed(1)} 秒 · 可改字、补释义、取消勾选；词库外的词必须填中文释义才能导入
              </div>
              <div className="flex flex-wrap gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 inline-flex items-center gap-1"
                >
                  <Upload size={13} /> 换一张
                </button>
                <button
                  type="button"
                  onClick={reset}
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 inline-flex items-center gap-1"
                >
                  <RotateCcw size={13} /> 清空重来
                </button>
              </div>
            </div>
          </div>

          {items.length > 0 && (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {items.map((item) => (
                <div key={item.key} className={`flex items-center gap-2 p-2 rounded-lg border ${item.checked ? 'border-primary-100 bg-primary-50/40' : 'border-gray-100 bg-gray-50 opacity-60'}`}>
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => updateItem(item.key, { checked: e.target.checked })}
                    className="w-4 h-4 accent-primary-500 shrink-0"
                  />
                  <input
                    value={item.word}
                    onChange={(e) => updateItem(item.key, { word: e.target.value })}
                    className="w-32 sm:w-40 px-2 py-1.5 rounded-md border border-gray-200 text-sm font-semibold text-gray-800 focus:outline-none focus:border-primary-500"
                  />
                  <input
                    value={item.meaning}
                    onChange={(e) => updateItem(item.key, { meaning: e.target.value })}
                    placeholder={item.inDictionary ? '中文释义（可留空用词库释义）' : '词库外单词，请补中文释义（必填）'}
                    className="flex-1 min-w-0 px-2 py-1.5 rounded-md border border-gray-200 text-sm text-gray-700 focus:outline-none focus:border-primary-500"
                  />
                  <div className="hidden md:flex flex-col items-end shrink-0 w-28 text-right">
                    <span className={`text-[11px] px-1.5 py-0.5 rounded-full whitespace-nowrap ${item.inDictionary ? 'bg-white border border-gray-200 text-gray-500' : 'bg-orange-100 text-orange-700'}`}>
                      {item.levelName}
                    </span>
                    {item.correctedFrom && (
                      <span className="text-[11px] text-blue-600 mt-0.5 whitespace-nowrap">已纠正：{item.correctedFrom}</span>
                    )}
                    {!item.correctedFrom && item.recognizedMeaning && item.recognizedMeaning !== item.meaning && (
                      <span className="text-[11px] text-gray-400 mt-0.5 truncate max-w-full" title={item.recognizedMeaning}>图中：{item.recognizedMeaning}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {items.length > 0 && (
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={handleImport}
                disabled={importing || checkedItems.length === 0}
                className="flex-1 py-2.5 rounded-lg bg-primary-500 text-white font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {importing ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                {importing ? '导入中...' : `确认导入选中的 ${checkedItems.length} 个词${mode === 'vocab' ? `到「${bookName || '词汇本'}」` : '到错题本'}`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default HandwritingImport;
