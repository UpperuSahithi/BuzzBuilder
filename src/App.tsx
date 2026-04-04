import React, { useState, useEffect } from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, 
  LineChart, Line, PieChart, Pie, Cell 
} from 'recharts';
import { 
  Rocket, Search, TrendingUp, DollarSign, Users, Target, 
  ChevronRight, Loader2, Image as ImageIcon, MessageSquare, 
  Globe, Share2, AlertCircle, LogIn, LogOut, History, Save,
  Maximize2, Crop, Wand2, Sparkles, Zap, Download
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { performFullAnalysis, generateMarketingPoster, editMarketingImage, getQuickInsight } from './services/gemini';
import { ProductInput, AnalysisResult } from './types';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { auth, db, googleProvider, OperationType, handleFirestoreError } from './lib/firebase';
import { signInWithPopup, signOut, onAuthStateChanged, User } from 'firebase/auth';
import { collection, addDoc, query, where, orderBy, onSnapshot, Timestamp, doc, setDoc } from 'firebase/firestore';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

const ASPECT_RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9", "21:9"];
const IMAGE_SIZES = ["1K", "2K", "4K"];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [step, setStep] = useState<'input' | 'loading' | 'result' | 'history'>('input');
  const [history, setHistory] = useState<any[]>([]);
  
  // Image Studio State
  const [posterConfig, setPosterConfig] = useState({
    aspectRatio: "3:4",
    imageSize: "1K"
  });
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [editPrompt, setEditPrompt] = useState('');
  const [isEditingImage, setIsEditingImage] = useState(false);

  // Quick Insight State
  const [quickQuery, setQuickQuery] = useState('');
  const [quickResult, setQuickResult] = useState('');
  const [isGettingInsight, setIsGettingInsight] = useState(false);

  const [input, setInput] = useState<ProductInput>({
    name: '',
    domain: '',
    description: '',
    targetAudience: '',
    budgetRange: '',
    brandTone: 'Professional',
    competitors: []
  });
  const [competitorInput, setCompetitorInput] = useState('');
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthReady(true);
      if (u) {
        // Sync user to Firestore
        const userRef = doc(db, 'users', u.uid);
        setDoc(userRef, {
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
          photoURL: u.photoURL,
          createdAt: Timestamp.now()
        }, { merge: true }).catch(err => handleFirestoreError(err, OperationType.WRITE, 'users'));
      }
    });
    return () => unsubscribe();
  }, []);

  // History Listener
  useEffect(() => {
    if (user) {
      const q = query(
        collection(db, 'analyses'),
        where('userId', '==', user.uid),
        orderBy('createdAt', 'desc')
      );
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setHistory(data);
      }, (err) => handleFirestoreError(err, OperationType.LIST, 'analyses'));
      return () => unsubscribe();
    }
  }, [user]);

  const handleDownloadPoster = () => {
    if (!result?.posterUrl) return;
    const link = document.createElement('a');
    link.href = result.posterUrl;
    link.download = `marketing-poster-${input.name.toLowerCase().replace(/\s+/g, '-')}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error(err);
      setError('Login failed');
    }
  };

  const handleLogout = () => signOut(auth);

  const saveAnalysis = async (data: AnalysisResult) => {
    if (!user) return;
    try {
      // Create a clean copy of the result without the large base64 posterUrl
      const dataToSave = {
        competitors: data.competitors,
        strategy: data.strategy,
        projections: data.projections.map(p => ({
          month: p.month,
          ourProfit: Number(p.ourProfit.toFixed(2)),
          leaderProfit: Number(p.leaderProfit.toFixed(2)),
          ourSentiment: Number(p.ourSentiment.toFixed(2)),
          leaderSentiment: Number(p.leaderSentiment.toFixed(2))
        }))
      };

      await addDoc(collection(db, 'analyses'), {
        userId: user.uid,
        productName: input.name,
        productDomain: input.domain,
        input: {
          ...input,
          description: input.description.slice(0, 5000) // Safety cap for description
        },
        result: dataToSave,
        createdAt: Timestamp.now()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'analyses');
    }
  };

  const handleAddCompetitor = () => {
    if (competitorInput.trim()) {
      setInput(prev => ({
        ...prev,
        competitors: [...prev.competitors, competitorInput.trim()]
      }));
      setCompetitorInput('');
    }
  };

  const handleRemoveCompetitor = (index: number) => {
    setInput(prev => ({
      ...prev,
      competitors: prev.competitors.filter((_, i) => i !== index)
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStep('loading');
    setError(null);
    try {
      const data = await performFullAnalysis(input);
      
      // Generate initial poster with default config
      const poster = await generateMarketingPoster(
        `A high-quality, professional marketing poster for ${input.name}. ${data.strategy.posterPrompt}. Brand tone: ${input.brandTone}. Style: Modern, clean, impactful.`,
        posterConfig.aspectRatio,
        posterConfig.imageSize
      );
      
      const finalData = { ...data, posterUrl: poster };
      setResult(finalData);
      if (user) await saveAnalysis(finalData);
      setStep('result');
    } catch (err) {
      console.error(err);
      setError('Failed to generate analysis. Please try again.');
      setStep('input');
    }
  };

  const handleRegeneratePoster = async () => {
    if (!result) return;
    setIsGeneratingImage(true);
    try {
      const poster = await generateMarketingPoster(
        `A high-quality, professional marketing poster for ${input.name}. ${result.strategy.posterPrompt}. Brand tone: ${input.brandTone}. Style: Modern, clean, impactful.`,
        posterConfig.aspectRatio,
        posterConfig.imageSize
      );
      setResult(prev => prev ? { ...prev, posterUrl: poster } : null);
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const handleEditImage = async () => {
    if (!result?.posterUrl || !editPrompt) return;
    setIsEditingImage(true);
    try {
      const edited = await editMarketingImage(result.posterUrl, editPrompt, posterConfig.aspectRatio);
      if (edited) {
        setResult(prev => prev ? { ...prev, posterUrl: edited } : null);
        setEditPrompt('');
      }
    } finally {
      setIsEditingImage(false);
    }
  };

  const handleQuickInsight = async () => {
    if (!quickQuery) return;
    setIsGettingInsight(true);
    try {
      const insight = await getQuickInsight(quickQuery);
      setQuickResult(insight);
    } finally {
      setIsGettingInsight(false);
    }
  };

  if (step === 'loading') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full text-center space-y-6">
          <div className="relative">
            <div className="absolute inset-0 bg-blue-500/20 blur-3xl rounded-full animate-pulse" />
            <Loader2 className="w-16 h-16 text-blue-600 animate-spin mx-auto relative" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-slate-900">Architecting Your Campaign</h2>
            <p className="text-slate-500">Scraping market data, analyzing competitors, and generating creative assets...</p>
          </div>
          <div className="flex flex-col gap-2 text-sm text-slate-400">
            <div className="flex items-center gap-2 justify-center">
              <Search className="w-4 h-4" /> <span>Scraping web for competitors...</span>
            </div>
            <div className="flex items-center gap-2 justify-center">
              <TrendingUp className="w-4 h-4" /> <span>Calculating financial projections...</span>
            </div>
            <div className="flex items-center gap-2 justify-center">
              <ImageIcon className="w-4 h-4" /> <span>Generating AI marketing poster...</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (step === 'result' && result) {
    return (
      <div className="min-h-screen bg-slate-50 pb-20">
        {/* Header */}
        <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
          <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="bg-blue-600 p-2 rounded-lg">
                <Rocket className="w-5 h-5 text-white" />
              </div>
              <h1 className="font-bold text-xl text-slate-900">BuzzBuilder</h1>
            </div>
            <div className="flex items-center gap-2 sm:gap-4">
              {user ? (
                <div className="flex items-center gap-2 sm:gap-3">
                  <button 
                    onClick={() => setStep('history')}
                    className="text-sm font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1"
                  >
                    <History className="w-4 h-4" /> <span className="hidden xs:inline">History</span>
                  </button>
                  <div className="h-4 w-px bg-slate-200 hidden xs:block" />
                  <img src={user.photoURL || ''} className="w-8 h-8 rounded-full border border-slate-200" alt="" />
                  <button onClick={handleLogout} className="text-sm font-medium text-rose-600 hover:text-rose-700 hidden sm:inline">Logout</button>
                </div>
              ) : (
                <button onClick={handleLogin} className="flex items-center gap-2 bg-slate-900 text-white px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold hover:bg-slate-800 transition-all">
                  <LogIn className="w-4 h-4" /> <span className="hidden xs:inline">Sign In</span>
                </button>
              )}
              <button 
                onClick={() => setStep('input')}
                className="text-xs sm:text-sm font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
              >
                New Analysis
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-7xl mx-auto px-4 py-8 space-y-8">
          {/* Quick Insight Bar */}
          <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 rounded-2xl shadow-lg text-white">
            <div className="flex flex-col md:flex-row items-center gap-4">
              <div className="flex items-center gap-3 shrink-0">
                <Zap className="w-6 h-6 text-yellow-400" />
                <h3 className="font-bold">Quick Market Insight</h3>
              </div>
              <div className="flex-1 w-full relative">
                <input 
                  type="text" 
                  placeholder="Ask a fast question about this market..."
                  className="w-full bg-white/10 border border-white/20 rounded-xl px-4 py-2 outline-none focus:bg-white/20 transition-all placeholder:text-white/50"
                  value={quickQuery}
                  onChange={e => setQuickQuery(e.target.value)}
                  onKeyPress={e => e.key === 'Enter' && handleQuickInsight()}
                />
                <button 
                  onClick={handleQuickInsight}
                  disabled={isGettingInsight}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 hover:bg-white/10 rounded-lg transition-all disabled:opacity-50"
                >
                  {isGettingInsight ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              </div>
            </div>
            {quickResult && (
              <div className="mt-4 p-4 bg-white/10 rounded-xl text-sm border border-white/5 animate-in fade-in slide-in-from-top-2">
                <p className="font-medium opacity-90">{quickResult}</p>
              </div>
            )}
          </div>

          {/* Top Section: Slogan & Poster */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4">
                  <Globe className="w-6 h-6 text-slate-200" />
                </div>
                <h2 className="text-sm font-bold text-blue-600 uppercase tracking-wider mb-2">Primary Slogan</h2>
                <p className="text-2xl md:text-4xl font-black text-slate-900 leading-tight mb-4">
                  "{result.strategy.slogan}"
                </p>
                <div className="flex flex-wrap gap-2">
                  {result.strategy.tags.map(tag => (
                    <span key={tag} className="text-sm font-medium text-slate-500 bg-slate-100 px-3 py-1 rounded-full">
                      #{tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Target className="w-5 h-5 text-blue-600" />
                  Marketing Strategy
                </h3>
                <div className="prose prose-slate max-w-none">
                  <ReactMarkdown>{result.strategy.strategy}</ReactMarkdown>
                </div>
                <div className="pt-4 border-t border-slate-100">
                  <h4 className="text-sm font-bold text-slate-900 mb-3">Recommended Channels</h4>
                  <div className="flex flex-wrap gap-3">
                    {result.strategy.channels.map(channel => (
                      <div key={channel} className="flex items-center gap-2 bg-blue-50 text-blue-700 px-4 py-2 rounded-xl text-sm font-semibold">
                        <Share2 className="w-4 h-4" />
                        {channel}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-6">
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-blue-600" />
                    Image Studio
                  </h3>
                  <div className="flex items-center gap-2">
                    {result.posterUrl && (
                      <button
                        onClick={handleDownloadPoster}
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Download Poster"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    )}
                    <Sparkles className="w-4 h-4 text-yellow-500" />
                  </div>
                </div>
                
                <div className="relative group">
                  {result.posterUrl ? (
                    <img 
                      src={result.posterUrl} 
                      alt="Marketing Poster" 
                      className={cn(
                        "w-full object-cover rounded-xl shadow-lg transition-opacity",
                        (isGeneratingImage || isEditingImage) && "opacity-50"
                      )}
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full aspect-[3/4] bg-slate-100 rounded-xl flex flex-col items-center justify-center text-slate-400 p-4 text-center">
                      <ImageIcon className="w-8 h-8 mb-2 opacity-20" />
                      <p className="text-xs">Poster not stored in history to save space.</p>
                      <p className="text-[10px] opacity-60 mt-1">Use the button below to generate it.</p>
                    </div>
                  )}
                  {(isGeneratingImage || isEditingImage) && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
                    </div>
                  )}
                </div>

                <div className="space-y-4 pt-4 border-t border-slate-100">
                  <div className="grid grid-cols-1 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase">Aspect Ratio</label>
                      <select 
                        className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg p-2 outline-none"
                        value={posterConfig.aspectRatio}
                        onChange={e => setPosterConfig(prev => ({ ...prev, aspectRatio: e.target.value }))}
                      >
                        {ASPECT_RATIOS.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </div>
                  </div>
                  
                  <button 
                    onClick={handleRegeneratePoster}
                    disabled={isGeneratingImage}
                    className="w-full py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-all flex items-center justify-center gap-2"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Regenerate Poster
                  </button>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Edit with AI</label>
                    <div className="flex gap-2">
                      <input 
                        type="text" 
                        placeholder="e.g. Add more vibrant colors"
                        className="flex-1 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 outline-none"
                        value={editPrompt}
                        onChange={e => setEditPrompt(e.target.value)}
                      />
                      <button 
                        onClick={handleEditImage}
                        disabled={isEditingImage || !editPrompt}
                        className="p-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                      >
                        <Crop className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Competitor Analysis & Budget */}
          <div className="space-y-8">
            <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Search className="w-5 h-5 text-blue-600" />
                Competitor Insights
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="pb-4 font-bold text-slate-900">Competitor</th>
                      <th className="pb-4 font-bold text-slate-900">Sentiment</th>
                      <th className="pb-4 font-bold text-slate-900">Price</th>
                      <th className="pb-4 font-bold text-slate-900">Gap</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {result.competitors.map(comp => (
                      <tr key={comp.name}>
                        <td className="py-4 font-medium text-slate-700">{comp.name}</td>
                        <td className="py-4">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div 
                                className={cn(
                                  "h-full rounded-full",
                                  comp.sentiment > 0 ? "bg-emerald-500" : "bg-rose-500"
                                )}
                                style={{ width: `${Math.abs(comp.sentiment) * 100}%` }}
                              />
                            </div>
                            <span className="text-xs font-bold text-slate-500">
                              {(comp.sentiment * 100).toFixed(0)}%
                            </span>
                          </div>
                        </td>
                        <td className="py-4 text-sm text-slate-600">{comp.price}</td>
                        <td className="py-4 text-xs text-slate-500 italic">{comp.attributeGap}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="bg-blue-600 p-6 rounded-xl text-white">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium opacity-80">Suggested Market Price</span>
                  <DollarSign className="w-5 h-5" />
                </div>
                <div className="text-3xl font-bold">{result.strategy.suggestedPrice}</div>
                <p className="text-xs mt-2 opacity-80 italic">Optimized for market penetration based on competitor gap analysis.</p>
              </div>
            </div>

            <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-blue-600" />
                Budget Distribution
              </h3>
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={result.strategy.budgetMix}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={5}
                      dataKey="value"
                      nameKey="category"
                    >
                      {result.strategy.budgetMix.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend layout="vertical" align="right" verticalAlign="middle" />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Trend Analysis Graphs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-blue-600" />
                2-Year Profit Projection
              </h3>
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={result.projections}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="month" label={{ value: 'Months', position: 'insideBottom', offset: -5 }} />
                    <YAxis label={{ value: 'Margin %', angle: -90, position: 'insideLeft' }} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="ourProfit" name="Our Product" stroke="#3b82f6" strokeWidth={3} dot={false} />
                    <Line type="monotone" dataKey="leaderProfit" name="Market Leader" stroke="#94a3b8" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-blue-600" />
                Sentiment Polarity Trend
              </h3>
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={result.projections}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="month" />
                    <YAxis domain={[-1, 1]} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="ourSentiment" name="Our Sentiment" stroke="#10b981" strokeWidth={3} dot={false} />
                    <Line type="monotone" dataKey="leaderSentiment" name="Leader Sentiment" stroke="#94a3b8" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Auth Bar */}
      <div className="bg-white border-b border-slate-200 py-3">
        <div className="max-w-4xl mx-auto px-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Rocket className="w-5 h-5 text-blue-600" />
            <span className="font-bold text-slate-900">BuzzBuilder</span>
          </div>
          {isAuthReady && (
            user ? (
              <div className="flex items-center gap-4">
                <button 
                  onClick={() => setStep('history')}
                  className="text-sm font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1"
                >
                  <History className="w-4 h-4" /> History
                </button>
                <div className="flex items-center gap-2">
                  <img src={user.photoURL || ''} className="w-8 h-8 rounded-full border border-slate-200" alt="" />
                  <button onClick={handleLogout} className="text-sm font-medium text-rose-600 hover:text-rose-700">Logout</button>
                </div>
              </div>
            ) : (
              <button onClick={handleLogin} className="flex items-center gap-2 bg-slate-900 text-white px-4 py-2 rounded-xl text-sm font-bold hover:bg-slate-800 transition-all">
                <LogIn className="w-4 h-4" /> Sign In
              </button>
            )
          )}
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-12">
        {step === 'history' ? (
          <div className="space-y-8">
            <div className="flex items-center justify-between">
              <h2 className="text-3xl font-black text-slate-900">Your History</h2>
              <button onClick={() => setStep('input')} className="text-blue-600 font-bold hover:underline">Back to Input</button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {history.map(item => (
                <div 
                  key={item.id} 
                  onClick={() => {
                    setInput(item.input);
                    setResult(item.result);
                    setStep('result');
                  }}
                  className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-all cursor-pointer group"
                >
                  <div className="flex justify-between items-start mb-4">
                    <div className="bg-blue-50 p-2 rounded-lg text-blue-600">
                      <History className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">
                      {item.createdAt?.toDate().toLocaleDateString()}
                    </span>
                  </div>
                  <h3 className="font-bold text-slate-900 group-hover:text-blue-600 transition-colors">{item.productName}</h3>
                  <p className="text-sm text-slate-500 mt-1">{item.productDomain}</p>
                </div>
              ))}
              {history.length === 0 && (
                <div className="col-span-full py-20 text-center text-slate-400 italic">
                  No saved analyses yet. Generate one to see it here!
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="text-center mb-12 space-y-4">
              <div className="inline-flex items-center gap-2 bg-blue-600 text-white px-4 py-1.5 rounded-full text-sm font-bold shadow-lg shadow-blue-200">
                <Sparkles className="w-4 h-4" />
                AI-Powered Marketing Suite
              </div>
              <h1 className="text-3xl md:text-5xl font-black text-slate-900 tracking-tight">
                Architect Your <span className="text-blue-600">Perfect Campaign</span>
              </h1>
              <p className="text-lg md:text-xl text-slate-500 max-w-2xl mx-auto">
                From competitor analysis to AI posters and financial projections. 
                Everything you need to dominate your market.
              </p>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 shadow-xl shadow-slate-200/50 overflow-hidden">
              <form onSubmit={handleSubmit} className="p-8 md:p-12 space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Rocket className="w-4 h-4 text-blue-600" />
                      Product Name
                    </label>
                    <input
                      required
                      type="text"
                      placeholder="e.g. Lumina Smart Watch"
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all"
                      value={input.name}
                      onChange={e => setInput(prev => ({ ...prev, name: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Globe className="w-4 h-4 text-blue-600" />
                      Product Domain
                    </label>
                    <input
                      required
                      type="text"
                      placeholder="e.g. Wearable Technology"
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all"
                      value={input.domain}
                      onChange={e => setInput(prev => ({ ...prev, domain: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-blue-600" />
                    Product Description
                  </label>
                  <textarea
                    required
                    rows={3}
                    placeholder="Describe your product's unique value proposition..."
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all resize-none"
                    value={input.description}
                    onChange={e => setInput(prev => ({ ...prev, description: e.target.value }))}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Users className="w-4 h-4 text-blue-600" />
                      Target Audience
                    </label>
                    <input
                      required
                      type="text"
                      placeholder="e.g. Gen Z Athletes"
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all"
                      value={input.targetAudience}
                      onChange={e => setInput(prev => ({ ...prev, targetAudience: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <DollarSign className="w-4 h-4 text-blue-600" />
                      Budget Range
                    </label>
                    <input
                      required
                      type="text"
                      placeholder="e.g. $10k - $50k"
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all"
                      value={input.budgetRange}
                      onChange={e => setInput(prev => ({ ...prev, budgetRange: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-blue-600" />
                      Brand Tone
                    </label>
                    <select
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all"
                      value={input.brandTone}
                      onChange={e => setInput(prev => ({ ...prev, brandTone: e.target.value }))}
                    >
                      <option>Professional</option>
                      <option>Playful</option>
                      <option>Luxury</option>
                      <option>Minimalist</option>
                      <option>Bold & Energetic</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-4">
                  <label className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Search className="w-4 h-4 text-blue-600" />
                    Competitors (Optional - AI will find more)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Add a competitor..."
                      className="flex-1 px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all"
                      value={competitorInput}
                      onChange={e => setCompetitorInput(e.target.value)}
                      onKeyPress={e => e.key === 'Enter' && (e.preventDefault(), handleAddCompetitor())}
                    />
                    <button
                      type="button"
                      onClick={handleAddCompetitor}
                      className="px-6 py-3 bg-slate-900 text-white rounded-xl font-bold hover:bg-slate-800 transition-colors"
                    >
                      Add
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {input.competitors.map((comp, i) => (
                      <span key={i} className="flex items-center gap-2 bg-slate-100 text-slate-700 px-3 py-1.5 rounded-lg text-sm font-medium">
                        {comp}
                        <button type="button" onClick={() => handleRemoveCompetitor(i)} className="text-slate-400 hover:text-slate-600">
                          &times;
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                {error && (
                  <div className="p-4 bg-rose-50 text-rose-600 rounded-xl flex items-center gap-3 text-sm font-medium">
                    <AlertCircle className="w-5 h-5 shrink-0" />
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-4 bg-blue-600 text-white rounded-2xl font-bold text-lg hover:bg-blue-700 transition-all shadow-lg shadow-blue-200 flex items-center justify-center gap-2 group"
                >
                  Generate Full Analysis
                  <ChevronRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
