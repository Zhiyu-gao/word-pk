const { vocabBookApi, ocrApi } = require('../../utils/api');
const session = require('../../utils/session');

Page({
  data: {
    loading: true,
    error: '',
    books: [],
    showCreate: false,
    createForm: { name: '', description: '' },
    expandedId: 0,
    detail: null,
    detailLoading: false,
    addWordForm: { word: '', meaning: '', phonetic: '', example: '' },
    submitting: false,
    // 手写生词本拍照导入
    showOcr: false,
    ocrOnline: null,
    ocrModel: '',
    ocrRecognizing: false,
    ocrItems: [],
    ocrCheckedCount: 0,
    ocrNote: '',
    ocrError: '',
    ocrImporting: false,
  },

  onShow() {
    if (!session.ensureLogin()) return;
    this.loadBooks();
  },

  async loadBooks() {
    this.setData({ error: '' });
    try {
      const response = await vocabBookApi.list();
      const books = (response.data || []).map((book) => ({
        ...book,
        isAi: book.kind === 'ai_generated',
        displayName: (book.kind === 'ai_generated' ? '✨ ' : '') + book.name,
        comment: (book.meta && book.meta.comment) || '',
      }));
      this.setData({ loading: false, books });
    } catch (err) {
      this.setData({ loading: false, error: err.message || '加载词汇本失败' });
    }
  },

  toggleCreate() {
    this.setData({ showCreate: !this.data.showCreate });
  },

  onCreateInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`createForm.${field}`]: e.detail.value });
  },

  async submitCreate() {
    const { name, description } = this.data.createForm;
    if (!(name || '').trim()) {
      wx.showToast({ title: '请填写词汇本名称', icon: 'none' });
      return;
    }
    if (this.data.submitting) return;
    this.setData({ submitting: true, error: '' });
    try {
      await vocabBookApi.create({ name: name.trim(), description: (description || '').trim() || undefined });
      wx.showToast({ title: '词汇本已创建', icon: 'success' });
      this.setData({ createForm: { name: '', description: '' }, showCreate: false });
      await this.loadBooks();
    } catch (err) {
      this.setData({ error: err.message || '创建失败' });
    } finally {
      this.setData({ submitting: false });
    }
  },

  async toggleExpand(e) {
    const bookId = Number(e.currentTarget.dataset.id);
    if (this.data.expandedId === bookId) {
      this.setData({ expandedId: 0, detail: null, showOcr: false, ocrItems: [], ocrCheckedCount: 0, ocrNote: '', ocrError: '' });
      return;
    }
    this.setData({
      expandedId: bookId, detail: null, detailLoading: true, showOcr: false,
      ocrItems: [], ocrCheckedCount: 0, ocrNote: '', ocrError: '',
    });
    try {
      const response = await vocabBookApi.get(bookId);
      const detail = response.data || {};
      const words = (detail.words || []).map((item) => ({
        ...item,
        key: `w-${item.id}`,
      }));
      this.setData({ detail: { ...detail, words }, detailLoading: false });
    } catch (err) {
      this.setData({ detailLoading: false, error: err.message || '加载词汇本详情失败' });
    }
  },

  onWordInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`addWordForm.${field}`]: e.detail.value });
  },

  async submitAddWord() {
    const form = this.data.addWordForm;
    const bookId = this.data.expandedId;
    if (!bookId) return;
    if (!(form.word || '').trim() || !(form.meaning || '').trim()) {
      wx.showToast({ title: '单词和中文释义都要填', icon: 'none' });
      return;
    }
    if (this.data.submitting) return;
    this.setData({ submitting: true, error: '' });
    try {
      await vocabBookApi.addWord(bookId, {
        word: form.word.trim(),
        meaning: form.meaning.trim(),
        phonetic: (form.phonetic || '').trim() || undefined,
        example: (form.example || '').trim() || undefined,
      });
      wx.showToast({ title: '已加入词汇本', icon: 'success' });
      this.setData({ addWordForm: { word: '', meaning: '', phonetic: '', example: '' } });
      await this.loadBooks();
      // 重新拉取当前展开的词汇本详情
      const response = await vocabBookApi.get(bookId);
      const detail = response.data || {};
      const words = (detail.words || []).map((item) => ({ ...item, key: `w-${item.id}` }));
      this.setData({ detail: { ...detail, words } });
    } catch (err) {
      this.setData({ error: err.message || '添加失败' });
    } finally {
      this.setData({ submitting: false });
    }
  },

  // ============ 手写生词本拍照导入 ============
  toggleOcr() {
    const next = !this.data.showOcr;
    this.setData({ showOcr: next });
    if (next) this.refreshOcrStatus();
  },

  async refreshOcrStatus() {
    try {
      const response = await ocrApi.status();
      const data = response.data || {};
      this.setData({ ocrOnline: !!data.online, ocrModel: data.model || '' });
    } catch (err) {
      this.setData({ ocrOnline: false });
    }
  },

  chooseOcrImage() {
    if (this.data.ocrRecognizing) return;
    const handlePath = (filePath) => { if (filePath) this.recognizeOcr(filePath); };
    if (wx.chooseMedia) {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
        success: (res) => {
          const file = (res.tempFiles || [])[0];
          handlePath(file && file.tempFilePath);
        },
        fail: (err) => {
          if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
          this.setData({ ocrError: '选择照片失败，请重试或检查相册/相机权限' });
        },
      });
    } else {
      wx.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: (res) => handlePath((res.tempFilePaths || [])[0]),
      });
    }
  },

  async recognizeOcr(filePath) {
    this.setData({ ocrRecognizing: true, ocrError: '', ocrNote: '', ocrItems: [], ocrCheckedCount: 0 });
    try {
      const response = await ocrApi.recognize(filePath);
      const data = response.data || {};
      const items = (data.words || []).map((item, index) => ({
        key: `${index}-${item.word}`,
        word: item.word,
        meaning: (item.meaning || item.recognized_meaning || '').trim(),
        levelName: item.level_name || '',
        inDictionary: !!item.in_dictionary,
        correctedFrom: item.corrected_from || '',
        checked: true,
      }));
      const seconds = ((data.elapsed_ms || 0) / 1000).toFixed(1);
      this.setData({
        ocrItems: items,
        ocrCheckedCount: items.length,
        ocrNote: `${response.message || `识别到 ${items.length} 个单词`} · 用时 ${seconds} 秒`,
        ocrError: items.length ? '' : '没有从这张图里识别出英文单词，换一张更清晰、正对纸面的照片试试',
      });
    } catch (err) {
      this.setData({ ocrError: err.message || '识别失败，请检查手写识别模型（8082 端口）是否启动' });
    } finally {
      this.setData({ ocrRecognizing: false });
    }
  },

  updateOcrItems(mutator) {
    const next = this.data.ocrItems.map((item) => ({ ...item }));
    mutator(next);
    this.setData({ ocrItems: next, ocrCheckedCount: next.filter((item) => item.checked).length, ocrError: '' });
  },

  onOcrWordInput(e) {
    const index = Number(e.currentTarget.dataset.index);
    const value = e.detail.value;
    this.updateOcrItems((items) => { if (items[index]) items[index].word = value; });
  },

  onOcrMeaningInput(e) {
    const index = Number(e.currentTarget.dataset.index);
    const value = e.detail.value;
    this.updateOcrItems((items) => { if (items[index]) items[index].meaning = value; });
  },

  toggleOcrItem(e) {
    const index = Number(e.currentTarget.dataset.index);
    this.updateOcrItems((items) => { if (items[index]) items[index].checked = !items[index].checked; });
  },

  removeOcrItem(e) {
    const index = Number(e.currentTarget.dataset.index);
    this.updateOcrItems((items) => { items.splice(index, 1); });
  },

  resetOcr() {
    this.setData({ ocrItems: [], ocrCheckedCount: 0, ocrNote: '', ocrError: '' });
  },

  async submitOcrImport() {
    if (this.data.ocrImporting) return;
    const bookId = this.data.expandedId;
    if (!bookId) return;
    const selected = (this.data.ocrItems || []).filter((item) => item.checked && (item.word || '').trim());
    if (selected.length === 0) {
      this.setData({ ocrError: '请至少勾选一个要导入的单词' });
      return;
    }
    const missing = selected.find((item) => !item.inDictionary && !(item.meaning || '').trim());
    if (missing) {
      this.setData({ ocrError: `「${missing.word}」不在词库中，需要补上中文释义` });
      return;
    }
    this.setData({ ocrImporting: true, ocrError: '' });
    let ok = 0;
    const failures = [];
    try {
      for (const item of selected) {
        try {
          await vocabBookApi.addWord(bookId, {
            word: item.word.trim(),
            meaning: (item.meaning || '').trim() || '（待补充释义）',
          });
          ok += 1;
        } catch (err) {
          failures.push(`${item.word}：${err.message || '失败'}`);
        }
      }
      wx.showToast({ title: `已导入 ${ok} 个单词${failures.length ? `，${failures.length} 个失败` : ''}`, icon: 'none' });
      this.setData({ ocrItems: [], ocrCheckedCount: 0, ocrNote: '', showOcr: false });
      await this.loadBooks();
      const response = await vocabBookApi.get(bookId);
      const detail = response.data || {};
      const words = (detail.words || []).map((item) => ({ ...item, key: `w-${item.id}` }));
      this.setData({ detail: { ...detail, words } });
    } catch (err) {
      this.setData({ ocrError: err.message || '导入失败，请重试' });
    } finally {
      this.setData({ ocrImporting: false });
    }
  },

  goMistakes() {
    wx.switchTab({ url: '/pages/mistakes/mistakes' });
  },

  goIndex() {
    wx.switchTab({ url: '/pages/index/index' });
  },
});