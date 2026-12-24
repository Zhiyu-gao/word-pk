const { mistakeApi, ocrApi } = require('../../utils/api');
const { LEVELS } = require('../../utils/constants');
const session = require('../../utils/session');

const LEVEL_OPTIONS = LEVELS.map((item) => ({
  id: item.id,
  label: `Lv.${item.id} ${item.name}（${item.desc}）`,
}));

Page({
  data: {
    loading: true,
    error: '',
    tab: 'active',
    tabs: [
      { key: 'active', label: '待巩固' },
      { key: 'mastered', label: '已掌握' },
      { key: 'all', label: '全部' },
    ],
    mistakes: [],
    stats: { total: 0, active: 0, mastered: 0, by_level: {}, master_streak: 2 },
    levelChips: [],
    busyId: 0,
    showAdd: false,
    showImport: false,
    showGenerate: false,
    addForm: { word: '', meaning: '', phonetic: '', level: 2 },
    levelOptions: LEVEL_OPTIONS,
    importText: '',
    genSize: 30,
    genSizeOptions: [20, 30, 50, 80, 100],
    genSizeIndex: 1,
    genRatio: 0.4,
    genRatioIndex: 1,
    genRatioOptions: [
      { value: 0, label: '只用我的错题' },
      { value: 0.4, label: '错题为主 + 40% 同难度强化词（推荐）' },
      { value: 0.6, label: '错题 + 60% 同难度强化词' },
    ],
    generating: false,
    generated: null,
    books: [],
    submitting: false,
    // 手写本拍照识别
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
    this.loadList(this.data.tab);
    this.loadBooks();
  },

  async loadList(status) {
    this.setData({ error: '' });
    try {
      const response = await mistakeApi.list(status || this.data.tab);
      const data = response.data || {};
      const stats = data.stats || this.data.stats;
      const mistakes = (data.mistakes || []).map((item) => ({
        ...item,
        streakText: `连续答对 ${Math.min(item.correct_streak || 0, stats.master_streak || 2)}/${stats.master_streak || 2}`,
      }));
      const byLevel = stats.by_level || {};
      const levelChips = LEVEL_OPTIONS
        .filter((lv) => byLevel[String(lv.id)])
        .map((lv) => ({ id: lv.id, label: `Lv.${lv.id} × ${byLevel[String(lv.id)]}` }));
      const tabs = [
        { key: 'active', label: `待巩固 ${stats.active || 0}` },
        { key: 'mastered', label: `已掌握 ${stats.mastered || 0}` },
        { key: 'all', label: `全部 ${stats.total || 0}` },
      ];
      this.setData({ loading: false, mistakes, stats, levelChips, tabs });
    } catch (err) {
      this.setData({ loading: false, error: err.message || '加载错题本失败' });
    }
  },

  async loadBooks() {
    try {
      const response = await mistakeApi.generatedBooks();
      this.setData({ books: response.data || [] });
    } catch (err) {
      // 忽略
    }
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.key;
    if (tab === this.data.tab) return;
    this.setData({ tab, loading: true });
    this.loadList(tab);
  },

  toggleAdd() {
    this.setData({ showAdd: !this.data.showAdd, showImport: false, showOcr: false });
  },

  toggleImport() {
    this.setData({ showImport: !this.data.showImport, showAdd: false, showOcr: false });
  },

  // ============ 手写本拍照识别 ============
  toggleOcr() {
    const next = !this.data.showOcr;
    this.setData({ showOcr: next, showAdd: false, showImport: false });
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
    const handlePath = (filePath) => {
      if (filePath) this.recognizeOcr(filePath);
    };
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
      const words = data.words || [];
      const items = words.map((item, index) => ({
        key: `${index}-${item.word}`,
        word: item.word,
        meaning: (item.meaning || item.recognized_meaning || '').trim(),
        levelName: item.level_name || '',
        inDictionary: !!item.in_dictionary,
        correctedFrom: item.corrected_from || '',
        recognizedMeaning: item.recognized_meaning || '',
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
    const checkedCount = next.filter((item) => item.checked).length;
    this.setData({ ocrItems: next, ocrCheckedCount: checkedCount, ocrError: '' });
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
    const text = selected
      .map((item) => `${item.word.trim()},${(item.meaning || '').replace(/\s+/g, ' ').trim()}`)
      .join('\n');
    this.setData({ ocrImporting: true, ocrError: '' });
    try {
      const response = await mistakeApi.importText(text, 'ocr');
      const added = (response.data && response.data.added) || 0;
      wx.showToast({ title: `已导入 ${added} 个错词`, icon: 'success' });
      this.setData({ ocrItems: [], ocrCheckedCount: 0, ocrNote: '', showOcr: false });
      await this.loadList(this.data.tab);
    } catch (err) {
      this.setData({ ocrError: err.message || '导入失败，请重试' });
    } finally {
      this.setData({ ocrImporting: false });
    }
  },

  toggleGenerate() {
    this.setData({ showGenerate: !this.data.showGenerate, showOcr: false });
  },

  onAddInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`addForm.${field}`]: e.detail.value });
  },

  pickAddLevel(e) {
    this.setData({ 'addForm.level': Number(e.detail.value) });
  },

  async submitAdd() {
    const form = this.data.addForm;
    const word = (form.word || '').trim();
    if (!word) {
      wx.showToast({ title: '请填写英文单词', icon: 'none' });
      return;
    }
    if (this.data.submitting) return;
    this.setData({ submitting: true, error: '' });
    try {
      await mistakeApi.add({
        word,
        meaning: (form.meaning || '').trim() || undefined,
        phonetic: (form.phonetic || '').trim() || undefined,
        level: Number(form.level) || 2,
      });
      wx.showToast({ title: '已记入错题本', icon: 'success' });
      this.setData({
        addForm: { word: '', meaning: '', phonetic: '', level: 2 },
        showAdd: false,
      });
      await this.loadList(this.data.tab);
    } catch (err) {
      this.setData({ error: err.message || '添加失败' });
    } finally {
      this.setData({ submitting: false });
    }
  },

  onImportInput(e) {
    this.setData({ importText: e.detail.value });
  },

  async submitImport() {
    const text = (this.data.importText || '').trim();
    if (!text) {
      wx.showToast({ title: '先粘贴或输入错词列表', icon: 'none' });
      return;
    }
    if (this.data.submitting) return;
    this.setData({ submitting: true, error: '' });
    try {
      const response = await mistakeApi.importText(text);
      const data = response.data || {};
      const failed = data.failed || [];
      if (failed.length > 0) {
        const lines = failed.slice(0, 6).map((item) => item.line || item.reason || JSON.stringify(item)).join('\n');
        wx.showModal({
          title: `导入完成：成功 ${data.added || 0} 个`,
          content: `${failed.length} 行未识别：\n${lines}${failed.length > 6 ? '\n...' : ''}`,
          showCancel: false,
        });
      } else {
        wx.showToast({ title: `已导入 ${data.added || 0} 个错词`, icon: 'success' });
      }
      this.setData({ importText: '', showImport: false });
      await this.loadList(this.data.tab);
    } catch (err) {
      this.setData({ error: err.message || '导入失败' });
    } finally {
      this.setData({ submitting: false });
    }
  },

  async toggleMaster(e) {
    const id = Number(e.currentTarget.dataset.id);
    const isMastered = Number(e.currentTarget.dataset.mastered) === 1;
    if (this.data.busyId) return;
    this.setData({ busyId: id });
    try {
      await mistakeApi.setMaster(id, !isMastered);
      wx.showToast({ title: isMastered ? '已移回待巩固' : '已标记为掌握', icon: 'none' });
      await this.loadList(this.data.tab);
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    } finally {
      this.setData({ busyId: 0 });
    }
  },

  removeMistake(e) {
    const id = Number(e.currentTarget.dataset.id);
    wx.showModal({
      title: '删除错题',
      content: '删除后这个词的记录和掌握进度都会清空，确定删除吗？',
      confirmText: '删除',
      success: (res) => {
        if (!res.confirm) return;
        this.setData({ busyId: id });
        mistakeApi.remove(id)
          .then(() => {
            wx.showToast({ title: '已移除', icon: 'none' });
            return this.loadList(this.data.tab);
          })
          .catch((err) => wx.showToast({ title: err.message || '删除失败', icon: 'none' }))
          .finally(() => this.setData({ busyId: 0 }));
      },
    });
  },

  pickGenSize(e) {
    const index = Number(e.detail.value);
    this.setData({ genSizeIndex: index, genSize: this.data.genSizeOptions[index] || 30 });
  },

  pickGenRatio(e) {
    const index = Number(e.detail.value);
    const option = this.data.genRatioOptions[index] || this.data.genRatioOptions[1];
    this.setData({ genRatioIndex: index, genRatio: option.value });
  },

  async generateBank() {
    if (this.data.generating) return;
    if (!this.data.stats.total) {
      wx.showToast({ title: '错题本还是空的，先记录几道题', icon: 'none' });
      return;
    }
    this.setData({ generating: true, error: '' });
    try {
      const response = await mistakeApi.generateBank({
        size: Number(this.data.genSize),
        fresh_ratio: Number(this.data.genRatio),
      });
      const data = response.data || {};
      const composition = data.composition || {};
      const words = (data.words || []).map((item) => ({ ...item, key: `w-${item.id}` }));
      this.setData({
        generated: {
          book: data.book || {},
          composition,
          words,
          previewWords: words.slice(0, 16),
          aiLabel: composition.ai_used ? 'AI 诊断已生成' : '规则诊断（模型离线）',
        },
      });
      wx.showToast({ title: 'AI 强化词库已生成', icon: 'success' });
      await this.loadBooks();
    } catch (err) {
      this.setData({ error: err.message || '生成失败，请先在错题本里放几道题' });
    } finally {
      this.setData({ generating: false });
    }
  },

  goUseGenerated() {
    wx.showToast({ title: '回首页选「我的错题本」或「我的词汇本」即可用它 PK', icon: 'none', duration: 2500 });
    setTimeout(() => {
      wx.switchTab({ url: '/pages/index/index' });
    }, 600);
  },

  goDuelTab() {
    wx.switchTab({ url: '/pages/duel/duel' });
  },
});