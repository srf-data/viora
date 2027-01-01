import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Calendar,
  Check,
  Clock,
  CreditCard,
  FileSpreadsheet,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useFinance } from '../store/financeStore';
import { useAuth } from '../store/authStore';
import { VioraDatePicker } from './ui/VioraDatePicker';
import { VioraSelect } from './ui/VioraSelect';
import { PaymentMethod, PaymentSplit, SmartParsedItem, TransactionType } from '../types/finance';
import { parseNaturalLanguageInput } from '../utils/nlpParser';
import {
  extractPersonalControlBudgets,
  ImportedRowPreview,
  parseStatementFile,
} from '../utils/statementImporter';
import {
  formatBRL,
  formatDateBR,
  generateId,
  getMostFrequentCreditCard,
  getTodayISO,
  getYesterdayISO,
  resolveCreditExpenseStatus,
} from '../utils/formatters';

interface SmartEntryBarProps {
  onClose?: () => void;
  initialMode?: 'smart' | 'manual' | 'import';
  initialTxType?: TransactionType;
  embedded?: boolean;
}

export const SmartEntryBar: React.FC<SmartEntryBarProps> = ({
  onClose,
  initialMode = 'smart',
  initialTxType = 'expense',
  embedded = false,
}) => {
  const {
    accounts,
    cards,
    categories,
    transactions,
    investments,
    addTransaction,
    addTransactionsBatch,
    payCardInvoice,
    getCardCurrentInvoice,
    addInvestmentMovement,
    addCategory,
    updateCategoryBudget,
    savedPlaces,
    addSavedPlace,
    deleteSavedPlace,
    privacyMode,
  } = useFinance();

  const { getAccessToken } = useAuth();
  const [mode, setMode] = useState<'smart' | 'manual' | 'import'>(initialMode);

  // Smart NLP / Gemini AI state
  const [nlpText, setNlpText] = useState('');
  const [parsedDrafts, setParsedDrafts] = useState<SmartParsedItem[]>([]);
  const [hasParsed, setHasParsed] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [parseSource, setParseSource] = useState<'gemini' | 'local' | null>(null);
  const [fallbackHint, setFallbackHint] = useState<string | null>(null);

  // Geolocation & Places picker state (always shows establishment name, never street address)
  const [locLoading, setLocLoading] = useState(false);
  const [nearbyMerchant, setNearbyMerchant] = useState<string | null>(null);
  const [locStatus, setLocStatus] = useState<string | null>(null);
  const [placePickerOpen, setPlacePickerOpen] = useState(false);
  const [customPlaceInput, setCustomPlaceInput] = useState('');
  const placePickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!placePickerOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (placePickerRef.current && !placePickerRef.current.contains(e.target as Node)) {
        setPlacePickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlacePickerOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [placePickerOpen]);

  // Recent establishments extracted automatically from user transaction history
  const recentPlaces = useMemo(() => {
    const seen = new Set<string>(savedPlaces.map((p) => p.name.toLowerCase()));
    const list: string[] = [];
    for (const tx of transactions) {
      const m = tx.merchant?.trim();
      if (!m) continue;
      const key = m.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(m);
        if (list.length >= 6) break;
      }
    }
    return list;
  }, [transactions, savedPlaces]);

  const applySelectedPlace = (placeName: string) => {
    const clean = placeName.trim();
    if (!clean) return;
    setNearbyMerchant(clean);
    setMMerchant(clean);
    setParsedDrafts((prev) => prev.map((d) => ({ ...d, merchant: clean })));
    setLocStatus(null);
    setPlacePickerOpen(false);
  };

  // Preferred credit card (most frequently used card by the user)
  const preferredCardId = useMemo(
    () => getMostFrequentCreditCard(transactions, cards),
    [transactions, cards]
  );

  // Manual form state
  const [mType, setMType] = useState<TransactionType>(initialTxType);
  const [mDesc, setMDesc] = useState('');
  const [mAmount, setMAmount] = useState('');
  const [mDate, setMDate] = useState(getTodayISO());
  const [mCategoryId, setMCategoryId] = useState('cat_alimentacao');
  const [mSubcategory, setMSubcategory] = useState('');
  const [mMethod, setMMethod] = useState<PaymentMethod>('credit');
  const [mAccountId, setMAccountId] = useState(accounts[0]?.id ?? '');
  const [mToAccountId, setMToAccountId] = useState(accounts[1]?.id ?? '');
  const [mCardId, setMCardId] = useState(preferredCardId ?? cards[0]?.id ?? '');

  useEffect(() => {
    if (preferredCardId && !mCardId) {
      setMCardId(preferredCardId);
      setMMethod('credit');
    }
  }, [preferredCardId, mCardId]);
  const [mInstallments, setMInstallments] = useState(1);
  const [mRecurring, setMRecurring] = useState(false);
  const [mInvestmentId, setMInvestmentId] = useState('');
  const [mInvMovementType, setMInvMovementType] = useState<'resgate' | 'aporte' | 'rendimento'>('resgate');
  const [mUseSplit, setMUseSplit] = useState(false);
  const [mSplits, setMSplits] = useState<
    Array<{ id: string; method: PaymentMethod; amount: string; cardId: string; accountId: string }>
  >([]);
  const [mMerchant, setMMerchant] = useState('');
  const [mNotes, setMNotes] = useState('');
  const [mTags, setMTags] = useState('');
  const [mReceipt, setMReceipt] = useState('');
  const [mError, setMError] = useState<string | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [showNewCat, setShowNewCat] = useState(false);

  // Import state
  const [importRows, setImportRows] = useState<Array<ImportedRowPreview & { categoryId?: string }>>([]);
  const [importBudgets, setImportBudgets] = useState<Record<string, number> | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importAccountId, setImportAccountId] = useState(accounts[0]?.id ?? '');
  const [categorizingImport, setCategorizingImport] = useState(false);

  const filteredCategories = useMemo(
    () => categories.filter((c) => (mType === 'income' ? c.type === 'income' : c.type === 'expense')),
    [categories, mType]
  );

  const activeCategoryObj = useMemo(
    () => categories.find((c) => c.id === mCategoryId),
    [categories, mCategoryId]
  );

  const handleInterpret = async (overrideText?: string) => {
    const textToParse = (overrideText ?? nlpText).trim();
    if (!textToParse) return;
    setAiLoading(true);
    setFallbackHint(null);

    try {
      const token = await getAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const resp = await fetch('/api/parse-transaction', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: textToParse,
          todayISO: getTodayISO(),
          categories: categories.map((c) => ({ id: c.id, name: c.name, type: c.type })),
          cards: cards.map((c) => ({ id: c.id, name: c.name, institution: c.institution })),
          defaultCardId: preferredCardId ?? '',
        }),
      });

      if (resp.ok) {
        const json = await resp.json();
        if (Array.isArray(json.items) && json.items.length > 0) {
          const mapped: SmartParsedItem[] = json.items.map((it: any) => {
            const isInvoicePayment = it.type === 'invoice_payment';
            const isExpense = !isInvoicePayment && it.type !== 'income';
            const explicitCard = cards.find((c) => c.id === it.cardId);
            const resolvedMethod = (
              isInvoicePayment
                ? it.paymentMethod && it.paymentMethod !== 'credit'
                  ? it.paymentMethod
                  : 'pix'
                : it.paymentMethod || (isExpense && preferredCardId ? 'credit' : 'pix')
            ) as PaymentMethod;
            const validCard =
              explicitCard ??
              ((isInvoicePayment || (isExpense && resolvedMethod === 'credit')) && preferredCardId
                ? cards.find((c) => c.id === preferredCardId)
                : undefined);
            const validCat = categories.find((c) => c.id === it.categoryId);
            return {
              tempId: generateId('ai'),
              description: String(it.description || (isInvoicePayment ? `Pagamento Fatura ${validCard?.name || ''}`.trim() : 'Movimentação')),
              amount: Math.abs(Number(it.amount) || 0),
              type: isInvoicePayment ? 'invoice_payment' : isExpense ? 'expense' : 'income',
              categoryId: isInvoicePayment
                ? 'cat_outros'
                : validCat
                ? validCat.id
                : it.type === 'income'
                ? 'cat_rec_ativa'
                : 'cat_diversos',
              date: /^\d{4}-\d{2}-\d{2}$/.test(it.date) ? it.date : getTodayISO(),
              paymentMethod: resolvedMethod,
              cardId: isInvoicePayment || isExpense ? validCard?.id : undefined,
              accountId: validCard?.linkedAccountId ?? accounts[0]?.id,
              merchant: nearbyMerchant || undefined,
              notes: it.notes ? String(it.notes).trim() : undefined,
              installments: Number(it.installments) > 1 ? Number(it.installments) : undefined,
              isRecurring: Boolean(it.isRecurring),
              confidence: 0.98,
            };
          });
          setParsedDrafts(mapped);
          setParseSource('gemini');
          setHasParsed(true);
          return;
        }
      } else {
        const errBody = await resp.json().catch(() => ({}));
        setFallbackHint(errBody?.error || `HTTP ${resp.status}`);
      }
    } catch {
      setFallbackHint('Servidor IA offline (usando modo local)');
    } finally {
      setAiLoading(false);
    }

    const items = parseNaturalLanguageInput(textToParse, cards, accounts, categories, transactions);
    if (nearbyMerchant) {
      items.forEach((it) => {
        if (!it.merchant) it.merchant = nearbyMerchant;
      });
    }
    setParsedDrafts(items);
    setParseSource('local');
    setHasParsed(true);
  };

  const updateDraft = (tempId: string, patch: Partial<SmartParsedItem>) => {
    setParsedDrafts((prev) => prev.map((d) => (d.tempId === tempId ? { ...d, ...patch } : d)));
  };

  const removeDraft = (tempId: string) => {
    setParsedDrafts((prev) => prev.filter((d) => d.tempId !== tempId));
  };

  const handleConfirmSmart = () => {
    if (parsedDrafts.length === 0) return;

    const singleBatch: Parameters<typeof addTransactionsBatch>[0] = [];
    for (const item of parsedDrafts) {
      if (item.type === 'invoice_payment') {
        const targetCard =
          cards.find((c) => c.id === item.cardId) ??
          cards.find((c) => c.id === preferredCardId) ??
          cards[0];
        if (targetCard) {
          payCardInvoice({
            cardId: targetCard.id,
            cardName: targetCard.name,
            amount: item.amount,
            linkedAccountId: item.accountId ?? targetCard.linkedAccountId ?? accounts[0]?.id,
            date: item.date,
            paymentMethod: item.paymentMethod === 'credit' ? 'pix' : item.paymentMethod,
            description: item.description,
          });
          continue;
        }
      }

      const isCreditExpense = item.type === 'expense' && item.paymentMethod === 'credit';
      const resolvedStatus = isCreditExpense ? 'pending' : 'completed';

      if (item.installments && item.installments > 1) {
        addTransaction(
          {
            description: item.description,
            amount: item.amount,
            type: item.type,
            categoryId: item.categoryId,
            date: item.date,
            status: resolvedStatus,
            paymentMethod: item.paymentMethod,
            accountId: item.accountId ?? accounts[0]?.id,
            cardId: item.cardId,
            merchant: item.merchant,
            notes: item.notes,
            tags: item.isRecurring ? ['recorrente'] : [],
            isRecurring: item.isRecurring,
            recurrenceInterval: item.isRecurring ? 'monthly' : undefined,
          },
          item.installments
        );
      } else {
        singleBatch.push({
          description: item.description,
          amount: item.amount,
          type: item.type,
          categoryId: item.categoryId,
          date: item.date,
          status: resolvedStatus,
          paymentMethod: item.paymentMethod,
          accountId: item.accountId ?? accounts[0]?.id,
          cardId: item.cardId,
          merchant: item.merchant,
          notes: item.notes,
          tags: item.isRecurring ? ['recorrente'] : [],
          isRecurring: item.isRecurring,
          recurrenceInterval: item.isRecurring ? 'monthly' : undefined,
        });
      }
    }

    if (singleBatch.length > 0) {
      addTransactionsBatch(singleBatch);
    }

    setNlpText('');
    setParsedDrafts([]);
    setHasParsed(false);
    setNearbyMerchant(null);
    onClose?.();
  };

  // Optional geolocation with explicit user action & graceful fallback
  const handleDetectLocation = () => {
    if (!('geolocation' in navigator)) {
      setLocStatus('Geolocalização não suportada neste navegador.');
      return;
    }
    setLocLoading(true);
    setLocStatus(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const resp = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`
          );
          if (!resp.ok) throw new Error('Falha na consulta');
          const data = await resp.json();
          const addr = data?.address ?? {};
          const commercial =
            addr.shop ||
            addr.supermarket ||
            addr.restaurant ||
            addr.cafe ||
            addr.bakery ||
            addr.pharmacy ||
            addr.mall ||
            addr.fuel ||
            addr.amenity;

          const looksLikeStreet =
            typeof commercial === 'string' &&
            /^(rua|av\.?|avenida|travessa|alameda|estrada|rodovia|praça|praca|largo)\b/i.test(commercial.trim());

          // Never assume residential street/address is a commercial establishment
          if (commercial && !looksLikeStreet) {
            setNearbyMerchant(String(commercial));
            setMMerchant(String(commercial));
            setLocStatus(null);
          } else {
            setNearbyMerchant(null);
            setLocStatus('Nenhum estabelecimento comercial identificado neste local.');
          }
        } catch {
          setNearbyMerchant(null);
          setLocStatus('Não foi possível consultar estabelecimentos próximos agora.');
        } finally {
          setLocLoading(false);
        }
      },
      () => {
        setLocLoading(false);
        setLocStatus('Permissão de localização não concedida. Campo mantido vazio.');
      },
      { timeout: 7000 }
    );
  };

  const parseAmountInput = (raw: string): number => {
    const cleaned = raw.replace(/R\$\s*/gi, '').replace(/\s+/g, '').trim();
    if (!cleaned) return NaN;
    if (cleaned.includes(',') && cleaned.includes('.')) {
      return parseFloat(cleaned.replace(/\./g, '').replace(',', '.'));
    }
    if (cleaned.includes(',')) {
      return parseFloat(cleaned.replace(',', '.'));
    }
    return parseFloat(cleaned);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setMError(null);
    const numeric = parseAmountInput(mAmount);
    const isLinkedInvestment =
      mType === 'income' && mCategoryId === 'cat_rec_passiva' && Boolean(mInvestmentId);
    const isInvoicePay = mType === 'invoice_payment';
    const isSplitExpense = mType === 'expense' && mUseSplit;

    if (!isLinkedInvestment && !isInvoicePay && !mDesc.trim()) {
      setMError('Informe uma descrição para a movimentação.');
      return;
    }

    if (isSplitExpense) {
      const parsedSplits: PaymentSplit[] = mSplits
        .map((sp) => {
          const val = parseAmountInput(sp.amount);
          const spCard =
            sp.method === 'credit' || sp.method === 'debit'
              ? cards.find((c) => c.id === sp.cardId) ?? cards[0]
              : undefined;
          const spStatus: 'completed' | 'pending' =
            sp.method === 'credit' ? resolveCreditExpenseStatus(mDate, spCard) : 'completed';
          return {
            method: sp.method,
            amount: isNaN(val) ? 0 : Math.round(val * 100) / 100,
            cardId: sp.method === 'credit' || sp.method === 'debit' ? spCard?.id : undefined,
            accountId: sp.accountId || spCard?.linkedAccountId || mAccountId || accounts[0]?.id,
            status: spStatus,
          };
        })
        .filter((sp) => sp.amount > 0);

      if (parsedSplits.length < 2) {
        setMError('No Pagamento Misto, informe pelo menos 2 formas com valores maiores que zero.');
        return;
      }

      const splitSum = Math.round(parsedSplits.reduce((s, sp) => s + sp.amount, 0) * 100) / 100;
      const hasPendingCredit = parsedSplits.some((sp) => sp.status === 'pending');

      addTransaction(
        {
          description: mDesc.trim(),
          amount: splitSum,
          type: 'expense',
          categoryId: mCategoryId,
          subcategory: mSubcategory || undefined,
          date: mDate,
          status: hasPendingCredit ? 'pending' : 'completed',
          paymentMethod: parsedSplits[0].method,
          paymentSplits: parsedSplits,
          accountId: mAccountId || accounts[0]?.id,
          cardId: parsedSplits.find((sp) => sp.cardId)?.cardId,
          merchant: mMerchant.trim() || undefined,
          notes: mNotes.trim() || undefined,
          tags: [
            ...mTags
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean),
            'pagamento_misto',
          ],
          isRecurring: mRecurring,
          recurrenceInterval: mRecurring ? 'monthly' : undefined,
          receiptName: mReceipt || undefined,
        },
        1
      );

      setMDesc('');
      setMAmount('');
      setMNotes('');
      setMTags('');
      setMReceipt('');
      setMUseSplit(false);
      setMSplits([]);
      onClose?.();
      return;
    }

    if (isNaN(numeric) || numeric <= 0) {
      setMError('Informe um valor numérico válido maior que zero (ex: 150,00).');
      return;
    }

    if (isInvoicePay) {
      const targetCard = cards.find((c) => c.id === mCardId) ?? cards[0];
      if (!targetCard) {
        setMError('Cadastre pelo menos um cartão de crédito para pagar a fatura.');
        return;
      }
      payCardInvoice({
        cardId: targetCard.id,
        cardName: targetCard.name,
        amount: numeric,
        linkedAccountId: mAccountId || targetCard.linkedAccountId || accounts[0]?.id,
        date: mDate,
        paymentMethod: mMethod === 'credit' ? 'pix' : mMethod,
        description: mDesc.trim() || undefined,
      });
      setMDesc('');
      setMAmount('');
      setMNotes('');
      onClose?.();
      return;
    }

    if (isLinkedInvestment) {
      addInvestmentMovement(
        mInvestmentId,
        {
          type: mInvMovementType,
          amount: numeric,
          date: mDate,
          note: mNotes.trim() || undefined,
        },
        {
          syncAccountId: mAccountId || accounts[0]?.id,
          customDescription: mDesc.trim() || undefined,
        }
      );
      setMDesc('');
      setMAmount('');
      setMNotes('');
      setMInvestmentId('');
      onClose?.();
      return;
    }

    const safeMethod: PaymentMethod =
      mType === 'transfer'
        ? 'transfer'
        : mType === 'income' && (mMethod === 'credit' || mMethod === 'debit' || mMethod === 'boleto')
        ? 'pix'
        : mMethod;

    addTransaction(
      {
        description: mDesc.trim(),
        amount: numeric,
        type: mType,
        categoryId:
          mType === 'transfer'
            ? 'cat_diversos'
            : mCategoryId,
        subcategory: mSubcategory || undefined,
        date: mDate,
        status: mType === 'expense' && safeMethod === 'credit' ? 'pending' : 'completed',
        paymentMethod: safeMethod,
        accountId: mAccountId || accounts[0]?.id,
        toAccountId: mType === 'transfer' ? mToAccountId : undefined,
        cardId:
          (safeMethod === 'credit' || safeMethod === 'debit') && mType === 'expense'
            ? mCardId || cards[0]?.id
            : undefined,
        merchant: mMerchant.trim() || undefined,
        notes: mNotes.trim() || undefined,
        tags: mTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        isRecurring: mRecurring,
        recurrenceInterval: mRecurring ? 'monthly' : undefined,
        receiptName: mReceipt || undefined,
      },
      mMethod === 'credit' && mType === 'expense' ? mInstallments : 1
    );

    setMDesc('');
    setMAmount('');
    setMMerchant('');
    setMNotes('');
    setMTags('');
    setMReceipt('');
    setMInstallments(1);
    onClose?.();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const [rows, budgets] = await Promise.all([
        parseStatementFile(file, transactions),
        extractPersonalControlBudgets(file),
      ]);
      if (rows.length === 0) {
        setImportError('Nenhuma movimentação válida encontrada no arquivo. Verifique as colunas Data, Descrição e Valor.');
      }
      setImportRows(rows);
      setImportBudgets(budgets);
    } catch {
      setImportError('Não foi possível ler este arquivo. Envie um extrato CSV, OFX ou Excel (.xlsx).');
    }
  };

  const handleCategorizeImportWithAI = async () => {
    if (importRows.length === 0) return;
    setCategorizingImport(true);
    try {
      const token = await getAccessToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const resp = await fetch('/api/parse-transaction', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'categorize_batch',
          categories: categories.map((c) => ({ id: c.id, name: c.name, type: c.type })),
          descriptions: importRows.slice(0, 100).map((r) => ({ description: r.description, type: r.type })),
        }),
      });
      if (resp.ok) {
        const json = await resp.json();
        const map = new Map<number, string>();
        for (const m of json.mappings ?? []) {
          if (categories.some((c) => c.id === m.categoryId)) {
            map.set(m.index, m.categoryId);
          }
        }
        setImportRows((prev) =>
          prev.map((row, idx) => ({
            ...row,
            categoryId: map.get(idx) ?? row.categoryId,
          }))
        );
      }
    } finally {
      setCategorizingImport(false);
    }
  };

  const handleConfirmImport = () => {
    const selected = importRows.filter((r) => r.selected);
    if (selected.length === 0) return;
    addTransactionsBatch(
      selected.map((r) => ({
        description: r.description,
        amount: r.amount,
        type: r.type,
        categoryId: r.categoryId || (r.type === 'income' ? 'cat_rec_ativa' : 'cat_diversos'),
        subcategory: r.subcategory,
        date: r.date,
        status: 'completed',
        paymentMethod: 'debit',
        accountId: importAccountId || accounts[0]?.id,
        tags: ['importado'],
      }))
    );
    if (importBudgets) {
      for (const [catId, limit] of Object.entries(importBudgets)) {
        updateCategoryBudget(catId, limit);
      }
      setImportBudgets(null);
    }
    setImportRows([]);
    onClose?.();
  };

  const handleQuickCreateCategory = () => {
    if (!newCatName.trim()) return;
    addCategory({
      name: newCatName.trim(),
      type: mType === 'income' ? 'income' : 'expense',
      color: '#a78bfa',
      icon: 'Tag',
      subcategories: [],
    });
    setNewCatName('');
    setShowNewCat(false);
  };

  return (
    <div className={embedded ? 'space-y-4' : 'space-y-5'}>
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex p-1 rounded-xl"
          style={{ backgroundColor: 'var(--bg-muted)' }}
        >
          {[
            { id: 'smart', label: 'Lançamento Inteligente', icon: Sparkles },
            { id: 'manual', label: 'Formulário', icon: Plus },
            { id: 'import', label: 'Importar CSV/OFX/Excel', icon: FileSpreadsheet },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id as typeof mode)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                <Icon size={14} style={{ color: active ? 'var(--accent-secondary)' : undefined }} />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div ref={placePickerRef} className="relative">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPlacePickerOpen((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer"
              style={{
                backgroundColor: nearbyMerchant ? 'var(--accent-soft)' : 'var(--bg-card)',
                borderColor: placePickerOpen ? 'var(--accent-primary)' : 'var(--border-subtle)',
                color: nearbyMerchant ? 'var(--accent-secondary)' : 'var(--text-secondary)',
              }}
              title="Escolher, detectar ou cadastrar estabelecimento"
            >
              {locLoading ? <Loader2 size={13} className="animate-spin" /> : <MapPin size={13} />}
              <span className="max-w-[160px] truncate">{nearbyMerchant || 'Estabelecimento'}</span>
            </button>
            {nearbyMerchant && (
              <button
                type="button"
                onClick={() => {
                  setNearbyMerchant(null);
                  setMMerchant('');
                }}
                className="p-1.5 rounded-lg border cursor-pointer hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                title="Limpar estabelecimento"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {placePickerOpen && (
            <div
              className="absolute left-0 mt-2 z-50 w-[min(320px,calc(100vw-3.5rem))] p-3.5 rounded-2xl border space-y-3 animate-fade-up"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-strong)',
                boxShadow: 'var(--shadow-modal)',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Local / Estabelecimento</span>
                <button
                  type="button"
                  onClick={handleDetectLocation}
                  disabled={locLoading}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                >
                  {locLoading ? <Loader2 size={11} className="animate-spin" /> : <Navigation size={11} />}
                  Detectar GPS
                </button>
              </div>

              {locStatus && (
                <p className="text-[11px] leading-snug" style={{ color: 'var(--warning)' }}>
                  {locStatus}
                </p>
              )}

              {/* Manual input + Save preset */}
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={customPlaceInput}
                  onChange={(e) => setCustomPlaceInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && customPlaceInput.trim()) {
                      e.preventDefault();
                      applySelectedPlace(customPlaceInput);
                      setCustomPlaceInput('');
                    }
                  }}
                  placeholder="Nome do local (ex: Atacadão, Padaria...)"
                  className="viora-input w-full px-3 py-1.5 text-xs"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    disabled={!customPlaceInput.trim()}
                    onClick={() => {
                      addSavedPlace(customPlaceInput);
                      applySelectedPlace(customPlaceInput);
                      setCustomPlaceInput('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border disabled:opacity-40 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-muted)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Bookmark size={11} /> Salvar favorito
                  </button>
                  <button
                    type="button"
                    disabled={!customPlaceInput.trim()}
                    onClick={() => {
                      applySelectedPlace(customPlaceInput);
                      setCustomPlaceInput('');
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white disabled:opacity-40 cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  >
                    Usar agora
                  </button>
                </div>
              </div>

              {/* Saved Favorite Places */}
              {savedPlaces.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                    <Bookmark size={10} /> Meus Estabelecimentos
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {savedPlaces.map((place) => (
                      <div
                        key={place.id}
                        className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-lg text-[11px] border"
                        style={{
                          backgroundColor:
                            nearbyMerchant === place.name ? 'var(--accent-soft)' : 'var(--bg-muted)',
                          borderColor: 'var(--border-subtle)',
                          color:
                            nearbyMerchant === place.name ? 'var(--accent-secondary)' : 'var(--text-primary)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => applySelectedPlace(place.name)}
                          className="cursor-pointer font-medium"
                        >
                          {place.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSavedPlace(place.id)}
                          className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                          title="Remover favorito"
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recent Places */}
              {recentPlaces.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                    <Clock size={10} /> Recentes
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentPlaces.map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => applySelectedPlace(name)}
                        className="px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer hover:border-[var(--accent-primary)] transition-colors"
                        style={{
                          backgroundColor: 'var(--bg-card-elevated)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* MODE 1: SMART NATURAL LANGUAGE */}
      {mode === 'smart' && (
        <div className="space-y-4">
          <div ref={placePickerRef} className="relative">
            <textarea
              rows={embedded ? 2 : 3}
              value={nlpText}
              onChange={(e) => {
                setNlpText(e.target.value);
                if (hasParsed) setHasParsed(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleInterpret();
                }
              }}
              placeholder='Ex: "Hoje gastei 150 no mercado, 80 no shopping e 25 de Uber no Itaú" ou "Recebi 4500 de salário"'
              className="viora-input w-full p-4 pr-32 text-sm resize-none leading-relaxed"
            />
            <button
              type="button"
              onClick={() => handleInterpret()}
              disabled={!nlpText.trim() || aiLoading}
              className="absolute right-3 bottom-3 px-3.5 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-40 cursor-pointer transition-opacity"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              {aiLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              {aiLoading ? 'Analisando...' : 'Interpretar'}
            </button>
          </div>

          {/* Quick example pills */}
          {!hasParsed && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Exemplos rápidos:
              </span>
              {[
                'Hoje gastei 150 no mercado, 80 no shopping e 25 de Uber no Itaú',
                'Ontem paguei 120 de internet e 45 na farmácia no Nubank',
                'Comprei fone 600 em 3x no BTG',
                'Recebi 320 de dividendos',
              ].map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setNlpText(ex);
                    const items = parseNaturalLanguageInput(ex, cards, accounts, categories, transactions);
                    setParsedDrafts(items);
                    setHasParsed(true);
                  }}
                  className="text-[11px] px-2.5 py-1 rounded-lg border transition-colors cursor-pointer hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--bg-muted)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {ex}
                </button>
              ))}
            </div>
          )}

          {/* Parsed editable preview */}
          {hasParsed && (
            <div className="space-y-3 animate-fade-up">
              {parsedDrafts.length === 0 ? (
                <div
                  className="p-4 rounded-xl border text-xs"
                  style={{
                    backgroundColor: 'var(--bg-muted)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Não identifiquei valores numéricos na frase. Tente algo como{' '}
                  <strong>"Gastei 85 no mercado no Nubank"</strong>.
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
                      <span>
                        {parsedDrafts.length}{' '}
                        {parsedDrafts.length === 1
                          ? 'movimentação identificada'
                          : 'movimentações identificadas'}
                      </span>
                      {parseSource && (
                        <span
                          className="text-[10px] px-2 py-0.5 rounded-full font-semibold"
                          style={{
                            backgroundColor: parseSource === 'gemini' ? 'var(--accent-soft)' : 'var(--bg-muted)',
                            color: parseSource === 'gemini' ? 'var(--accent-secondary)' : 'var(--text-muted)',
                          }}
                        >
                          {parseSource === 'gemini' ? 'Gemini IA' : 'Motor Local'}
                        </span>
                      )}
                      {fallbackHint && parseSource === 'local' && (
                        <span className="text-[10px] font-normal" style={{ color: 'var(--text-muted)' }}>
                          ({fallbackHint})
                        </span>
                      )}
                    </span>
                    <span className="text-xs font-semibold tabular-nums" style={{ color: 'var(--accent-secondary)' }}>
                      Total:{' '}
                      {formatBRL(
                        parsedDrafts.reduce((s, d) => s + d.amount, 0),
                        privacyMode
                      )}
                    </span>
                  </div>

                  <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
                    {parsedDrafts.map((draft) => (
                      <div
                        key={draft.tempId}
                        className="p-3.5 rounded-2xl border space-y-2.5"
                        style={{
                          backgroundColor: 'var(--bg-card-elevated)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <VioraSelect
                            compact
                            value={draft.type}
                            onChange={(val) => {
                              const nextType = val as 'income' | 'expense' | 'invoice_payment';
                              updateDraft(draft.tempId, {
                                type: nextType,
                                categoryId:
                                  nextType === 'income'
                                    ? 'cat_rec_ativa'
                                    : nextType === 'invoice_payment'
                                    ? 'cat_outros'
                                    : 'cat_diversos',
                                cardId:
                                  nextType === 'invoice_payment'
                                    ? draft.cardId || preferredCardId || cards[0]?.id
                                    : draft.cardId,
                                paymentMethod:
                                  nextType === 'invoice_payment' ? 'pix' : draft.paymentMethod,
                              });
                            }}
                            className="w-32"
                            options={[
                              { value: 'expense', label: 'Despesa', colorDot: '#fb7185' },
                              { value: 'income', label: 'Receita', colorDot: '#34d399' },
                              { value: 'invoice_payment', label: 'Pagar Fatura', colorDot: '#8b5cf6' },
                            ]}
                          />

                          <input
                            type="text"
                            value={draft.description}
                            onChange={(e) =>
                              updateDraft(draft.tempId, { description: e.target.value })
                            }
                            className="viora-input flex-1 min-w-[140px] px-2.5 py-1 text-xs font-medium"
                          />

                          <div className="flex items-center gap-1">
                            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                              R$
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              value={draft.amount}
                              onChange={(e) =>
                                updateDraft(draft.tempId, {
                                  amount: parseFloat(e.target.value) || 0,
                                })
                              }
                              className="viora-input w-24 px-2 py-1 text-xs font-semibold tabular-nums"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => removeDraft(draft.tempId)}
                            className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                            title="Remover item"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        {/* Editable Tags Row */}
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {draft.type === 'invoice_payment' ? (
                            <>
                              <VioraSelect
                                compact
                                value={draft.cardId || preferredCardId || cards[0]?.id || ''}
                                onChange={(val) => {
                                  const card = cards.find((c) => c.id === val);
                                  updateDraft(draft.tempId, {
                                    cardId: val,
                                    accountId: card?.linkedAccountId ?? accounts[0]?.id,
                                  });
                                }}
                                className="min-w-[165px]"
                                options={cards.map((c) => ({
                                  value: c.id,
                                  label: `Fatura ${c.name} (${formatBRL(getCardCurrentInvoice(c.id), privacyMode)})`,
                                }))}
                              />
                              {(() => {
                                const cid = draft.cardId || preferredCardId || cards[0]?.id;
                                const openAmt = cid ? getCardCurrentInvoice(cid) : 0;
                                if (openAmt <= 0) return null;
                                return (
                                  <button
                                    type="button"
                                    onClick={() => updateDraft(draft.tempId, { amount: openAmt })}
                                    className="px-2 py-1 rounded-lg text-[10.5px] font-semibold cursor-pointer transition-colors"
                                    style={{
                                      backgroundColor: 'var(--accent-soft)',
                                      color: 'var(--accent-secondary)',
                                    }}
                                    title="Preencher com o valor total da fatura aberta"
                                  >
                                    Fatura completa ({formatBRL(openAmt, privacyMode)})
                                  </button>
                                );
                              })()}
                            </>
                          ) : (
                            <VioraSelect
                              compact
                              value={draft.categoryId}
                              onChange={(val) => updateDraft(draft.tempId, { categoryId: val })}
                              className="min-w-[130px]"
                              options={categories
                                .filter((c) => c.type === draft.type)
                                .map((c) => ({ value: c.id, label: c.name, colorDot: c.color }))}
                            />
                          )}

                          <VioraDatePicker
                            compact
                            clearable={false}
                            value={draft.date}
                            onChange={(val) => updateDraft(draft.tempId, { date: val })}
                            className="w-[125px]"
                          />

                          {draft.type !== 'invoice_payment' && (
                            <VioraSelect
                              compact
                              value={
                                draft.cardId
                                  ? `${draft.paymentMethod === 'debit' ? 'debit' : 'credit'}:${draft.cardId}`
                                  : draft.paymentMethod
                              }
                              onChange={(val) => {
                                if (val.startsWith('credit:') || val.startsWith('debit:')) {
                                  const [methodPart, cardIdPart] = val.split(':');
                                  const card = cards.find((c) => c.id === cardIdPart);
                                  if (card) {
                                    const nextMethod = methodPart as 'credit' | 'debit';
                                    updateDraft(draft.tempId, {
                                      cardId: card.id,
                                      accountId: card.linkedAccountId ?? accounts[0]?.id,
                                      paymentMethod: nextMethod,
                                      installments: nextMethod === 'debit' ? undefined : draft.installments,
                                    });
                                  }
                                } else {
                                  updateDraft(draft.tempId, {
                                    cardId: undefined,
                                    paymentMethod: val as PaymentMethod,
                                    installments: val === 'credit' ? draft.installments : undefined,
                                  });
                                }
                              }}
                              className="min-w-[155px]"
                              options={[
                                ...cards.flatMap((c) => [
                                  {
                                    value: `credit:${c.id}`,
                                    label: `${c.name} (Crédito)`,
                                    group: 'Cartões — Crédito',
                                  },
                                  {
                                    value: `debit:${c.id}`,
                                    label: `${c.name} (Débito)`,
                                    group: 'Cartões — Débito',
                                  },
                                ]),
                                { value: 'pix', label: 'Pix', group: 'Outras formas' },
                                { value: 'debit', label: 'Débito (sem cartão)', group: 'Outras formas' },
                                { value: 'cash', label: 'Dinheiro', group: 'Outras formas' },
                                { value: 'boleto', label: 'Boleto', group: 'Outras formas' },
                                { value: 'transfer', label: 'Transferência', group: 'Outras formas' },
                              ]}
                            />
                          )}

                          {draft.type === 'expense' && draft.paymentMethod === 'credit' && (
                            <VioraSelect
                              compact
                              value={String(draft.installments ?? 1)}
                              onChange={(v) => {
                                const n = Number(v);
                                updateDraft(draft.tempId, { installments: n > 1 ? n : undefined });
                              }}
                              className="w-[82px]"
                              options={[1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24].map((n) => ({
                                value: String(n),
                                label: n === 1 ? 'À vista' : `${n}x`,
                              }))}
                            />
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              updateDraft(draft.tempId, { isRecurring: !draft.isRecurring })
                            }
                            className="px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 border cursor-pointer transition-colors"
                            style={{
                              backgroundColor: draft.isRecurring ? 'var(--income-soft)' : 'var(--bg-muted)',
                              borderColor: draft.isRecurring ? 'rgba(52, 211, 153, 0.3)' : 'var(--border-subtle)',
                              color: draft.isRecurring ? 'var(--income)' : 'var(--text-muted)',
                            }}
                            title="Clique para alternar entre lançamento único e recorrente mensal"
                          >
                            <Repeat size={11} />
                            {draft.isRecurring ? 'Mensal' : 'Único'}
                          </button>
                        </div>

                        {draft.notes !== undefined && (
                          <input
                            type="text"
                            value={draft.notes}
                            onChange={(e) => updateDraft(draft.tempId, { notes: e.target.value })}
                            placeholder="Comentário / detalhe (opcional)"
                            className="viora-input w-full px-2.5 py-1 text-[11px]"
                            style={{ color: 'var(--text-secondary)' }}
                          />
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setParsedDrafts([]);
                        setHasParsed(false);
                      }}
                      className="px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmSmart}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    >
                      <Check size={15} />
                      Confirmar {parsedDrafts.length}{' '}
                      {parsedDrafts.length === 1 ? 'lançamento' : 'lançamentos'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODE 2: CONVENTIONAL FORM */}
      {mode === 'manual' && (
        <form onSubmit={handleManualSubmit} className="space-y-4">
          {mError && (
            <div
              className="px-3 py-2 rounded-xl text-xs font-medium"
              style={{ backgroundColor: 'var(--expense-soft)', color: 'var(--expense)' }}
            >
              {mError}
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl" style={{ backgroundColor: 'var(--bg-muted)' }}>
            {[
              { id: 'expense', label: 'Despesa' },
              { id: 'income', label: 'Receita' },
              { id: 'transfer', label: 'Transferência' },
              { id: 'invoice_payment', label: 'Pagar Fatura' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  const next = t.id as TransactionType;
                  setMType(next);
                  if (next === 'income') {
                    setMCategoryId('cat_rec_ativa');
                    if (mMethod === 'credit' || mMethod === 'debit' || mMethod === 'boleto') {
                      setMMethod('pix');
                    }
                  } else if (next === 'expense') {
                    setMCategoryId('cat_alimentacao');
                    setMMethod(preferredCardId ? 'credit' : 'pix');
                    setMInvestmentId('');
                  } else if (next === 'invoice_payment') {
                    setMInvestmentId('');
                    if (mMethod === 'credit' || mMethod === 'debit') setMMethod('pix');
                    const targetCid = mCardId || preferredCardId || cards[0]?.id || '';
                    if (targetCid) {
                      setMCardId(targetCid);
                      const openAmt = getCardCurrentInvoice(targetCid);
                      if (openAmt > 0 && !mAmount) {
                        setMAmount(openAmt.toFixed(2).replace('.', ','));
                      }
                    }
                  } else {
                    setMInvestmentId('');
                  }
                }}
                className="py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer"
                style={{
                  backgroundColor: mType === t.id ? 'var(--bg-card)' : 'transparent',
                  color: mType === t.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                Descrição
              </label>
              <input
                type="text"
                required={
                  !(mType === 'income' && mCategoryId === 'cat_rec_passiva' && Boolean(mInvestmentId)) &&
                  mType !== 'invoice_payment'
                }
                value={mDesc}
                onChange={(e) => setMDesc(e.target.value)}
                placeholder={
                  mType === 'invoice_payment'
                    ? 'Opcional (ex: Pagamento parcial fatura)'
                    : mType === 'income' && mCategoryId === 'cat_rec_passiva' && mInvestmentId
                    ? 'Opcional (gera automaticamente pelo ativo)'
                    : 'Ex: Supermercado, Salário, Fatura Itaú'
                }
                className="viora-input w-full px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                Valor (R$)
              </label>
              <input
                type="text"
                required={!(mType === 'expense' && mUseSplit)}
                value={mAmount}
                onChange={(e) => setMAmount(e.target.value)}
                placeholder={mType === 'expense' && mUseSplit ? 'Auto (soma das partes)' : '0,00'}
                className="viora-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          {/* Date shortcuts */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Data
                </label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMDate(getTodayISO())}
                    className="text-[10px] px-2 py-0.5 rounded-md cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                  >
                    Hoje
                  </button>
                  <button
                    type="button"
                    onClick={() => setMDate(getYesterdayISO())}
                    className="text-[10px] px-2 py-0.5 rounded-md cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-secondary)' }}
                  >
                    Ontem
                  </button>
                </div>
              </div>
              <VioraDatePicker
                clearable={false}
                value={mDate}
                onChange={setMDate}
              />
            </div>

            {mType !== 'transfer' && mType !== 'invoice_payment' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Categoria
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowNewCat((v) => !v)}
                    className="text-[10px] cursor-pointer"
                    style={{ color: 'var(--accent-secondary)' }}
                  >
                    + Nova
                  </button>
                </div>
                {showNewCat ? (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="Nome da categoria"
                      className="viora-input flex-1 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleQuickCreateCategory}
                      className="px-2.5 py-1.5 rounded-lg text-xs text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    >
                      Criar
                    </button>
                  </div>
                ) : (
                  <VioraSelect
                    value={mCategoryId}
                    onChange={(val) => {
                      setMCategoryId(val);
                      setMSubcategory('');
                      if (val !== 'cat_rec_passiva') setMInvestmentId('');
                    }}
                    options={filteredCategories.map((c) => ({
                      value: c.id,
                      label: c.name,
                      colorDot: c.color,
                    }))}
                  />
                )}
              </div>
            )}
          </div>

          {/* Credit Card Invoice Payment Selector (Full or Partial) */}
          {mType === 'invoice_payment' && (
            <div
              className="p-3.5 rounded-2xl border space-y-2.5"
              style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
            >
              {cards.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Nenhum cartão cadastrado ainda. Cadastre um cartão em <strong>Contas &amp; Cartões</strong> para pagar faturas.
                </p>
              ) : (
                <>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                      <CreditCard size={12} /> Cartão da fatura
                    </label>
                    <VioraSelect
                      value={mCardId || preferredCardId || cards[0]?.id || ''}
                      onChange={(cid) => {
                        setMCardId(cid);
                        const openAmt = getCardCurrentInvoice(cid);
                        if (openAmt > 0) {
                          setMAmount(openAmt.toFixed(2).replace('.', ','));
                        }
                      }}
                      options={cards.map((c) => ({
                        value: c.id,
                        label: `${c.name} (•••• ${c.lastFour || '0000'}) — Fatura atual: ${formatBRL(getCardCurrentInvoice(c.id), privacyMode)}`,
                      }))}
                    />
                  </div>
                  {(() => {
                    const activeCid = mCardId || preferredCardId || cards[0]?.id || '';
                    const openAmt = activeCid ? getCardCurrentInvoice(activeCid) : 0;
                    const typedAmt = parseAmountInput(mAmount);
                    const isPartialPreview = !isNaN(typedAmt) && typedAmt > 0 && openAmt > 0 && typedAmt < openAmt - 0.01;
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span style={{ color: 'var(--text-muted)' }}>
                          {openAmt <= 0
                            ? 'Fatura atual zerada. Você ainda pode registrar um adiantamento.'
                            : isPartialPreview
                            ? `Pagamento parcial: restarão ${formatBRL(openAmt - typedAmt, privacyMode)} na fatura.`
                            : 'Informe o valor total para quitar ou um valor menor para pagar parte da fatura.'}
                        </span>
                        {openAmt > 0 && (
                          <button
                            type="button"
                            onClick={() => setMAmount(openAmt.toFixed(2).replace('.', ','))}
                            className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer shrink-0"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                          >
                            Fatura completa ({formatBRL(openAmt, privacyMode)})
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          )}

          {/* Linked Investment Selector when Receita Passiva is chosen */}
          {mType === 'income' && mCategoryId === 'cat_rec_passiva' && (
            <div
              className="p-3.5 rounded-2xl border space-y-3"
              style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Ativo / Investimento cadastrado
                  </label>
                  <VioraSelect
                    value={mInvestmentId}
                    onChange={setMInvestmentId}
                    options={[
                      { value: '', label: 'Nenhum (lançamento avulso)' },
                      ...investments.map((inv) => ({
                        value: inv.id,
                        label: `${inv.ticker}${inv.broker ? ` • ${inv.broker}` : ''} (${formatBRL(inv.quantity * inv.currentPrice, privacyMode)})`,
                      })),
                    ]}
                  />
                </div>

                {mInvestmentId && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Movimentação no ativo
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 p-1 rounded-xl" style={{ backgroundColor: 'var(--bg-card)' }}>
                      {[
                        { id: 'resgate', label: 'Saída / Resgate' },
                        { id: 'aporte', label: 'Entrada / Aporte' },
                        { id: 'rendimento', label: 'Rendimento' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setMInvMovementType(opt.id as 'resgate' | 'aporte' | 'rendimento')}
                          className="py-1.5 px-1.5 text-[10.5px] font-semibold rounded-lg transition-all cursor-pointer truncate"
                          style={{
                            backgroundColor:
                              mInvMovementType === opt.id ? 'var(--accent-primary)' : 'transparent',
                            color: mInvMovementType === opt.id ? '#fff' : 'var(--text-secondary)',
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {mInvestmentId && (
                <p className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                  {mInvMovementType === 'resgate'
                    ? 'Debita do investimento selecionado e lança como Receita Passiva na conta.'
                    : mInvMovementType === 'aporte'
                    ? 'Soma como Entrada (aporte) no investimento selecionado e registra saída da conta.'
                    : 'Soma como Rendimento no investimento selecionado e registra como Receita Passiva.'}
                </p>
              )}
            </div>
          )}

          {/* Subcategory & Payment Method */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {activeCategoryObj &&
              activeCategoryObj.subcategories.length > 0 &&
              mType !== 'transfer' &&
              !(mType === 'income' && mCategoryId === 'cat_rec_passiva' && mInvestmentId) && (
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Subcategoria
                  </label>
                  <VioraSelect
                    value={mSubcategory}
                    onChange={setMSubcategory}
                    options={[
                      { value: '', label: 'Opcional' },
                      ...activeCategoryObj.subcategories.map((sub) => ({ value: sub, label: sub })),
                    ]}
                  />
                </div>
              )}

            <div className="space-y-1">
              <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                {mType === 'transfer'
                  ? 'Conta de origem'
                  : mType === 'income' && mInvestmentId && mInvMovementType === 'aporte'
                  ? 'Conta de origem'
                  : mType === 'income'
                  ? 'Conta de destino'
                  : 'Conta'}
              </label>
              <VioraSelect
                value={mAccountId}
                onChange={setMAccountId}
                options={accounts.map((a) => ({ value: a.id, label: a.name, colorDot: a.color }))}
              />
            </div>

            {mType === 'transfer' ? (
              <div className="space-y-1">
                <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Conta de destino
                </label>
                <VioraSelect
                  value={mToAccountId}
                  onChange={setMToAccountId}
                  options={accounts.map((a) => ({ value: a.id, label: a.name, colorDot: a.color }))}
                />
              </div>
            ) : (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {mType === 'income' ? 'Forma de recebimento' : 'Forma de pagamento'}
                  </label>
                  {mType === 'expense' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!mUseSplit) {
                          const totalTyped = parseAmountInput(mAmount);
                          const halfStr =
                            !isNaN(totalTyped) && totalTyped > 0
                              ? (totalTyped / 2).toFixed(2).replace('.', ',')
                              : '';
                          setMSplits([
                            {
                              id: generateId('sp'),
                              method: preferredCardId ? 'credit' : 'pix',
                              amount: halfStr,
                              cardId: preferredCardId ?? cards[0]?.id ?? '',
                              accountId: mAccountId || accounts[0]?.id || '',
                            },
                            {
                              id: generateId('sp'),
                              method: 'pix',
                              amount: halfStr,
                              cardId: '',
                              accountId: mAccountId || accounts[0]?.id || '',
                            },
                          ]);
                          setMUseSplit(true);
                        } else {
                          setMUseSplit(false);
                        }
                      }}
                      className="text-[10px] font-semibold cursor-pointer hover:underline"
                      style={{ color: 'var(--accent-secondary)' }}
                    >
                      {mUseSplit ? 'Método único' : '+ Dividir (Misto)'}
                    </button>
                  )}
                </div>
                {mType === 'expense' && mUseSplit ? (
                  <div
                    className="viora-input px-3 py-2 text-xs font-semibold flex items-center justify-between"
                    style={{ color: 'var(--accent-secondary)' }}
                  >
                    <span>Pagamento Misto ({mSplits.length})</span>
                  </div>
                ) : (
                  <VioraSelect
                    value={
                      (mType === 'income' || mType === 'invoice_payment') &&
                      (mMethod === 'credit' || mMethod === 'debit' || (mType === 'income' && mMethod === 'boleto'))
                        ? 'pix'
                        : mMethod
                    }
                    onChange={(v) => setMMethod(v as PaymentMethod)}
                    options={
                      mType === 'income'
                        ? [
                            { value: 'pix', label: 'Pix' },
                            { value: 'transfer', label: 'Transferência / TED' },
                            { value: 'cash', label: 'Dinheiro' },
                          ]
                        : mType === 'invoice_payment'
                        ? [
                            { value: 'pix', label: 'Pix' },
                            { value: 'transfer', label: 'Transferência / TED' },
                            { value: 'boleto', label: 'Boleto' },
                            { value: 'cash', label: 'Dinheiro' },
                          ]
                        : [
                            { value: 'credit', label: 'Cartão de Crédito' },
                            { value: 'debit', label: 'Cartão de Débito' },
                            { value: 'pix', label: 'Pix' },
                            { value: 'boleto', label: 'Boleto' },
                            { value: 'transfer', label: 'Transferência' },
                            { value: 'cash', label: 'Dinheiro' },
                          ]
                    }
                  />
                )}
              </div>
            )}
          </div>

          {/* Multi-method Split Payment Builder */}
          {mType === 'expense' && mUseSplit && (
            <div
              className="p-3.5 rounded-2xl border space-y-2.5"
              style={{ backgroundColor: 'var(--bg-muted)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Pagamento Misto — divida o valor entre formas de pagamento
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setMSplits((prev) => [
                      ...prev,
                      {
                        id: generateId('sp'),
                        method: 'cash',
                        amount: '',
                        cardId: preferredCardId ?? cards[0]?.id ?? '',
                        accountId: mAccountId || accounts[0]?.id || '',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold cursor-pointer hover:underline"
                  style={{ color: 'var(--accent-secondary)' }}
                >
                  <Plus size={11} /> Adicionar forma
                </button>
              </div>

              <div className="space-y-2">
                {mSplits.map((sp, idx) => (
                  <div key={sp.id} className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-6 sm:col-span-4">
                      <VioraSelect
                        compact
                        value={sp.method}
                        onChange={(v) =>
                          setMSplits((prev) =>
                            prev.map((row) =>
                              row.id === sp.id ? { ...row, method: v as PaymentMethod } : row
                            )
                          )
                        }
                        options={[
                          { value: 'credit', label: 'Crédito' },
                          { value: 'debit', label: 'Débito' },
                          { value: 'pix', label: 'Pix' },
                          { value: 'cash', label: 'Dinheiro' },
                          { value: 'boleto', label: 'Boleto' },
                          { value: 'transfer', label: 'Transferência' },
                        ]}
                      />
                    </div>

                    <div className="col-span-6 sm:col-span-4">
                      {(sp.method === 'credit' || sp.method === 'debit') && cards.length > 0 ? (
                        <VioraSelect
                          compact
                          value={sp.cardId || cards[0]?.id || ''}
                          onChange={(cid) =>
                            setMSplits((prev) =>
                              prev.map((row) => (row.id === sp.id ? { ...row, cardId: cid } : row))
                            )
                          }
                          options={cards.map((c) => ({ value: c.id, label: c.name }))}
                        />
                      ) : (
                        <VioraSelect
                          compact
                          value={sp.accountId || accounts[0]?.id || ''}
                          onChange={(aid) =>
                            setMSplits((prev) =>
                              prev.map((row) => (row.id === sp.id ? { ...row, accountId: aid } : row))
                            )
                          }
                          options={accounts.map((a) => ({ value: a.id, label: a.name }))}
                        />
                      )}
                    </div>

                    <div className={mSplits.length > 2 ? 'col-span-10 sm:col-span-3' : 'col-span-12 sm:col-span-3'}>
                      <input
                        type="text"
                        value={sp.amount}
                        onChange={(e) =>
                          setMSplits((prev) =>
                            prev.map((row) =>
                              row.id === sp.id ? { ...row, amount: e.target.value } : row
                            )
                          )
                        }
                        placeholder="0,00"
                        className="viora-input w-full px-2 py-1.5 text-xs tabular-nums text-right"
                      />
                    </div>

                    <div className="col-span-2 sm:col-span-1 flex justify-end">
                      {mSplits.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setMSplits((prev) => prev.filter((r) => r.id !== sp.id))}
                          className="p-1 rounded hover:bg-[var(--bg-card)] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                          title={`Remover parte ${idx + 1}`}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {(() => {
                const splitSum = mSplits.reduce((s, r) => {
                  const v = parseAmountInput(r.amount);
                  return s + (isNaN(v) ? 0 : Math.max(0, v));
                }, 0);
                const targetTotal = parseAmountInput(mAmount);
                const remaining =
                  !isNaN(targetTotal) && targetTotal > 0
                    ? Math.round((targetTotal - splitSum) * 100) / 100
                    : 0;

                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] tabular-nums">
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Total combinado:{' '}
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {formatBRL(splitSum, privacyMode)}
                      </strong>
                      {remaining > 0.01 && (
                        <span className="ml-1.5" style={{ color: 'var(--warning)' }}>
                          (faltam {formatBRL(remaining, privacyMode)})
                        </span>
                      )}
                    </span>

                    {remaining > 0.01 && mSplits.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const lastId = mSplits[mSplits.length - 1].id;
                          setMSplits((prev) =>
                            prev.map((row) => {
                              if (row.id !== lastId) return row;
                              const cur = parseAmountInput(row.amount);
                              const next = (isNaN(cur) ? 0 : cur) + remaining;
                              return { ...row, amount: next.toFixed(2).replace('.', ',') };
                            })
                          );
                        }}
                        className="px-2 py-0.5 rounded-lg font-semibold cursor-pointer"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
                      >
                        Completar restante ({formatBRL(remaining, privacyMode)})
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {!mUseSplit && (mMethod === 'credit' || mMethod === 'debit') && mType === 'expense' && cards.length > 0 && (
            <div className={`grid grid-cols-1 ${mMethod === 'credit' ? 'sm:grid-cols-2' : ''} gap-3`}>
              <div className="space-y-1">
                <label className="text-[11px] font-medium flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
                  <CreditCard size={12} /> {mMethod === 'debit' ? 'Cartão (Débito)' : 'Cartão (Crédito)'}
                </label>
                <VioraSelect
                  value={mCardId}
                  onChange={setMCardId}
                  options={cards.map((c) => ({
                    value: c.id,
                    label: `${c.name} (•••• ${c.lastFour || '0000'})`,
                  }))}
                />
              </div>
              {mMethod === 'credit' && (
                <div className="space-y-1">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Parcelamento
                  </label>
                  <VioraSelect
                    value={String(mInstallments)}
                    onChange={(v) => setMInstallments(Number(v))}
                    options={[1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24].map((n) => ({
                      value: String(n),
                      label: n === 1 ? 'À vista (1x)' : `${n}x (divide por mês)`,
                    }))}
                  />
                </div>
              )}
            </div>
          )}

          {/* Optional metadata */}
          <div className={`grid grid-cols-1 ${mType === 'income' && mInvestmentId ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-3`}>
            {!(mType === 'income' && mInvestmentId) && (
              <input
                type="text"
                value={mMerchant}
                onChange={(e) => setMMerchant(e.target.value)}
                placeholder="Estabelecimento (opcional)"
                className="viora-input px-3 py-2 text-xs"
              />
            )}
            <input
              type="text"
              value={mTags}
              onChange={(e) => setMTags(e.target.value)}
              placeholder="Tags separadas por vírgula"
              className="viora-input px-3 py-2 text-xs"
            />
            <label
              className="viora-input px-3 py-2 text-xs flex items-center gap-1.5 cursor-pointer truncate"
              style={{ color: 'var(--text-muted)' }}
            >
              <Upload size={13} />
              <span className="truncate">{mReceipt || 'Anexar comprovante'}</span>
              <input
                type="file"
                className="hidden"
                accept="image/*,.pdf"
                onChange={(e) => setMReceipt(e.target.files?.[0]?.name ?? '')}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
              <input
                type="checkbox"
                checked={mRecurring}
                onChange={(e) => setMRecurring(e.target.checked)}
                className="accent-violet-500 rounded"
              />
              Despesa / receita recorrente (assinatura mensal)
            </label>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Salvar movimentação
            </button>
          </div>
        </form>
      )}

      {/* MODE 3: IMPORT CSV / OFX / EXCEL */}
      {mode === 'import' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label
              className="flex-1 min-w-[220px] border-2 border-dashed rounded-2xl p-5 text-center cursor-pointer transition-colors"
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-muted)' }}
            >
              <Upload size={22} className="mx-auto mb-2" style={{ color: 'var(--accent-secondary)' }} />
              <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                Clique para selecionar extrato CSV, OFX ou Excel (.xlsx)
              </p>
              <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                O Viora identifica duplicidades automaticamente antes de salvar.
              </p>
              <input
                type="file"
                accept=".csv,.ofx,.xlsx,.xls"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          {importError && (
            <div className="p-3 rounded-xl text-xs" style={{ backgroundColor: 'var(--expense-soft)', color: 'var(--expense)' }}>
              {importError}
            </div>
          )}

          {importRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold">
                  {importRows.length} registros lidos ({importRows.filter((r) => r.isPossibleDuplicate).length}{' '}
                  possíveis duplicidades desmarcadas)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCategorizeImportWithAI}
                    disabled={categorizingImport}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold border cursor-pointer disabled:opacity-50"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--accent-secondary)',
                    }}
                  >
                    {categorizingImport ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                    Categorizar com IA
                  </button>
                  <VioraSelect
                    compact
                    align="right"
                    value={importAccountId}
                    onChange={setImportAccountId}
                    className="min-w-[160px]"
                    options={accounts.map((a) => ({ value: a.id, label: `Destino: ${a.name}` }))}
                  />
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto rounded-xl border" style={{ borderColor: 'var(--border-subtle)' }}>
                <table className="w-full text-xs">
                  <thead style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-secondary)' }}>
                    <tr>
                      <th className="p-2 text-left">Sel.</th>
                      <th className="p-2 text-left">Data</th>
                      <th className="p-2 text-left">Descrição</th>
                      <th className="p-2 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importRows.map((row) => (
                      <tr key={row.tempId} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="p-2">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              setImportRows((prev) =>
                                prev.map((r) =>
                                  r.tempId === row.tempId ? { ...r, selected: e.target.checked } : r
                                )
                              )
                            }
                            className="accent-violet-500"
                          />
                        </td>
                        <td className="p-2 tabular-nums">{formatDateBR(row.date)}</td>
                        <td className="p-2">
                          <div className="flex items-center gap-1.5">
                            <span>{row.description}</span>
                            {row.isPossibleDuplicate && (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px]"
                                style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
                              >
                                <AlertTriangle size={10} /> Duplicidade?
                              </span>
                            )}
                          </div>
                        </td>
                        <td
                          className="p-2 text-right font-semibold tabular-nums"
                          style={{ color: row.type === 'income' ? 'var(--income)' : 'var(--expense)' }}
                        >
                          {row.type === 'income' ? '+' : '-'} {formatBRL(row.amount, privacyMode)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportRows([])}
                  className="px-3 py-2 text-xs rounded-xl cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Limpar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="px-4 py-2 text-xs font-semibold text-white rounded-xl cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  Importar {importRows.filter((r) => r.selected).length} selecionados
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const QuickEntryModal: React.FC<{
  open: boolean;
  onClose: () => void;
  initialMode?: 'smart' | 'manual' | 'import';
  initialTxType?: TransactionType;
}> = ({ open, onClose, initialMode = 'smart', initialTxType = 'expense' }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl viora-card p-4 sm:p-6 animate-fade-up max-h-[92dvh] overflow-y-auto"
        style={{ boxShadow: 'var(--shadow-modal)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display text-lg font-bold">Nova movimentação</h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Digite naturalmente, use o formulário ou importe seu extrato.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl cursor-pointer"
            style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-secondary)' }}
          >
            <X size={16} />
          </button>
        </div>
        <SmartEntryBar onClose={onClose} initialMode={initialMode} initialTxType={initialTxType} />
      </div>
    </div>
  );
};
