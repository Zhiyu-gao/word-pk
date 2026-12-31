import React, { useEffect, useState, useCallback } from 'react';
import { BookOpen, Camera, Plus, Save } from 'lucide-react';
import { vocabBookApi } from '../services/api';
import { useGame } from '../context/GameContext';
import HandwritingImport from '../components/HandwritingImport';
import type { VocabBook, VocabBookDetail } from '../types';
import { getErrorResponseData } from '../services/errors';

interface VocabBooksProps {
  onNavigate?: (page: string) => void;
}

const VocabBooks: React.FC<VocabBooksProps> = ({ onNavigate }) => {
  const { user, setNotification } = useGame();
  const [books, setBooks] = useState<VocabBook[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<number | null>(null);
  const [bookDetail, setBookDetail] = useState<VocabBookDetail | null>(null);
  const [bookForm, setBookForm] = useState({ name: '', description: '' });
  const [wordForm, setWordForm] = useState({ word: '', meaning: '', phonetic: '', example: '' });
  const [isLoading, setIsLoading] = useState(false);
  const [showOcr, setShowOcr] = useState(false);

  const fetchBooks = useCallback(async () => {
    const response = await vocabBookApi.list();
    if (response.success) {
      setBooks(response.data);
      setSelectedBookId(current => current || response.data[0]?.id || null);
    }
  }, []);

  const fetchBookDetail = async (bookId: number) => {
    const response = await vocabBookApi.get(bookId);
    if (response.success) {
      setBookDetail(response.data);
    }
  };

  useEffect(() => {
    if (user) {
      fetchBooks();
    }
  }, [user, fetchBooks]);

  useEffect(() => {
    setShowOcr(false);
    if (selectedBookId) {
      fetchBookDetail(selectedBookId);
    } else {
      setBookDetail(null);
    }
  }, [selectedBookId]);

  const handleCreateBook = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!bookForm.name.trim()) return;

    setIsLoading(true);
    try {
      const response = await vocabBookApi.create({
        name: bookForm.name.trim(),
        description: bookForm.description.trim() || undefined,
      });
      if (response.success) {
        setBookForm({ name: '', description: '' });
        setSelectedBookId(response.data.id);
        await fetchBooks();
        setNotification('词汇本已创建');
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '创建失败');
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddWord = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedBookId || !wordForm.word.trim() || !wordForm.meaning.trim()) return;

    setIsLoading(true);
    try {
      const response = await vocabBookApi.addWord(selectedBookId, {
        word: wordForm.word.trim(),
        meaning: wordForm.meaning.trim(),
        phonetic: wordForm.phonetic.trim() || undefined,
        example: wordForm.example.trim() || undefined,
      });
      if (response.success) {
        setWordForm({ word: '', meaning: '', phonetic: '', example: '' });
        await fetchBookDetail(selectedBookId);
        await fetchBooks();
        setNotification('单词已加入词汇本');
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '添加单词失败');
    } finally {
      setIsLoading(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
        <div className="max-w-3xl mx-auto card text-center">
          <BookOpen className="mx-auto text-primary-500 mb-3" size={48} />
          <h1 className="text-2xl font-bold text-gray-800 mb-2">我的词汇本</h1>
          <p className="text-gray-500 mb-4">登录后可以创建自己的词汇本，用来学习或挑战。</p>
          <button onClick={() => onNavigate?.('login')} className="btn-primary">
            去登录
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-6">
          <h1 className="text-3xl font-bold text-white mb-2">我的词汇本</h1>
          <p className="text-white/80">创建自己的单词集合，用它来学习或发起挑战</p>
        </div>

        <div className="grid lg:grid-cols-[320px_1fr] gap-6">
          <div className="space-y-4">
            <form onSubmit={handleCreateBook} className="card">
              <h2 className="font-bold text-gray-800 mb-3 flex items-center gap-2">
                <Plus size={20} />
                新建词汇本
              </h2>
              <input
                value={bookForm.name}
                onChange={(event) => setBookForm({ ...bookForm, name: event.target.value })}
                placeholder="例如：我的易错词"
                className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500 mb-3"
              />
              <textarea
                value={bookForm.description}
                onChange={(event) => setBookForm({ ...bookForm, description: event.target.value })}
                placeholder="描述（选填）"
                rows={3}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500 mb-3"
              />
              <button disabled={isLoading || !bookForm.name.trim()} className="btn-primary w-full flex items-center justify-center gap-2">
                <Save size={18} />
                创建
              </button>
            </form>

            <div className="card">
              <h2 className="font-bold text-gray-800 mb-3">词汇本列表</h2>
              {books.length > 0 ? (
                <div className="space-y-2">
                  {books.map((book) => (
                    <button
                      key={book.id}
                      onClick={() => setSelectedBookId(book.id)}
                      className={`w-full text-left p-3 rounded-lg border transition-colors ${
                        selectedBookId === book.id
                          ? 'border-primary-500 bg-primary-50'
                          : 'border-gray-100 bg-gray-50 hover:bg-gray-100'
                      }`}
                    >
                      <div className="font-semibold text-gray-800">{book.name}</div>
                      <div className="text-sm text-gray-500">{book.word_count} 个单词</div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-sm text-gray-500">还没有词汇本</div>
              )}
            </div>
          </div>

          <div className="card">
            {bookDetail ? (
              <>
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3 mb-5">
                  <div>
                    <h2 className="text-2xl font-bold text-gray-800">{bookDetail.name}</h2>
                    <p className="text-gray-500">{bookDetail.description || '暂无描述'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 bg-primary-100 text-primary-700 rounded-full text-sm">
                      {bookDetail.words.length} 个单词
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowOcr((v) => !v)}
                      className="px-3 py-1.5 rounded-lg border border-primary-300 text-primary-700 text-sm font-semibold hover:bg-primary-50 inline-flex items-center gap-1"
                    >
                      <Camera size={15} /> 拍照上传手写生词本
                    </button>
                  </div>
                </div>

                {showOcr && (
                  <div className="mb-5">
                    <HandwritingImport
                      mode="vocab"
                      bookId={bookDetail.id}
                      bookName={bookDetail.name}
                      onImported={async () => {
                        await fetchBookDetail(bookDetail.id);
                        await fetchBooks();
                      }}
                    />
                  </div>
                )}

                <form onSubmit={handleAddWord} className="grid md:grid-cols-2 gap-3 mb-5 p-4 bg-gray-50 rounded-lg">
                  <input
                    value={wordForm.word}
                    onChange={(event) => setWordForm({ ...wordForm, word: event.target.value })}
                    placeholder="英文单词"
                    className="px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                  />
                  <input
                    value={wordForm.meaning}
                    onChange={(event) => setWordForm({ ...wordForm, meaning: event.target.value })}
                    placeholder="中文释义"
                    className="px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                  />
                  <input
                    value={wordForm.phonetic}
                    onChange={(event) => setWordForm({ ...wordForm, phonetic: event.target.value })}
                    placeholder="音标（选填）"
                    className="px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                  />
                  <input
                    value={wordForm.example}
                    onChange={(event) => setWordForm({ ...wordForm, example: event.target.value })}
                    placeholder="例句（选填）"
                    className="px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                  />
                  <button
                    disabled={isLoading || !wordForm.word.trim() || !wordForm.meaning.trim()}
                    className="md:col-span-2 btn-primary flex items-center justify-center gap-2"
                  >
                    <Plus size={18} />
                    加入单词
                  </button>
                </form>

                {bookDetail.words.length > 0 ? (
                  <div className="grid md:grid-cols-2 gap-3">
                    {bookDetail.words.map((word) => (
                      <div key={word.id} className="p-3 bg-white border border-gray-100 rounded-lg">
                        <div className="flex items-baseline gap-2">
                          <span className="font-bold text-gray-800">{word.word}</span>
                          {word.phonetic && <span className="text-sm text-gray-400">{word.phonetic}</span>}
                        </div>
                        <div className="text-gray-600 mt-1">{word.meaning}</div>
                        {word.example && <div className="text-xs text-gray-400 mt-2">{word.example}</div>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-10 text-gray-500">这个词汇本还没有单词</div>
                )}
              </>
            ) : (
              <div className="text-center py-16 text-gray-500">先创建或选择一个词汇本</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default VocabBooks;
