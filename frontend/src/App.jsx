import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Wallet,
  Copy,
  Check,
  ShieldCheck,
  Activity,
  Server,
  Settings,
  RefreshCw,
  UserPlus,
  Search,
  LogOut,
  ArrowDownLeft,
  Clock,
  Layers,
  AlertCircle,
  CheckCircle2,
  X,
  Database,
  Cpu,
  ExternalLink
} from 'lucide-react';

// Helper: Convert Wei string to formatted ETH string safely using BigInt
function formatWeiToEth(weiStr) {
  try {
    const wei = BigInt(weiStr || '0');
    const WEI_PER_ETH = BigInt('1000000000000000000');
    const ethWhole = wei / WEI_PER_ETH;
    const ethFrac = wei % WEI_PER_ETH;
    const fracStr = ethFrac.toString().padStart(18, '0').slice(0, 6);
    const trimmedFrac = fracStr.replace(/0+$/, '') || '00';
    return `${ethWhole.toString()}.${trimmedFrac}`;
  } catch {
    return '0.00';
  }
}

// Helper: Shorten Ethereum address or tx hash
function shortenHex(hex, head = 6, tail = 4) {
  if (!hex || hex.length <= head + tail + 3) return hex || '';
  return `${hex.slice(0, head)}...${hex.slice(-tail)}`;
}

// Deterministic pseudo-random generator seeded from an Ethereum address
function createAddressRng(address) {
  let seed = 0;
  const clean = (address || '0x0').toLowerCase();
  for (let i = 0; i < clean.length; i++) {
    seed = (seed * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Deterministic SVG QR-like Visual for Deposit Address
function AddressQRVisual({ address, size = 148 }) {
  const modules = 15;
  const cellSize = size / modules;

  const grid = useMemo(() => {
    const rng = createAddressRng(address);
    const matrix = Array.from({ length: modules }, () => Array(modules).fill(false));

    // Place 3 finder patterns (top-left, top-right, bottom-left)
    const drawFinder = (r0, c0) => {
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          const isBorder = r === 0 || r === 4 || c === 0 || c === 4;
          const isCenter = r === 2 && c === 2;
          matrix[r0 + r][c0 + c] = isBorder || isCenter;
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, modules - 5);
    drawFinder(modules - 5, 0);

    // Fill remaining cells deterministically
    for (let r = 0; r < modules; r++) {
      for (let c = 0; c < modules; c++) {
        const inTopLeft = r < 6 && c < 6;
        const inTopRight = r < 6 && c >= modules - 6;
        const inBottomLeft = r >= modules - 6 && c < 6;
        if (!inTopLeft && !inTopRight && !inBottomLeft) {
          matrix[r][c] = rng() > 0.48;
        }
      }
    }
    return matrix;
  }, [address]);

  return (
    <div className="p-3 bg-white rounded-xl inline-flex items-center justify-center shadow-lg shadow-black/40 border border-slate-700/50">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="block"
        role="img"
        aria-label={`QR visual for address ${address}`}
      >
        <rect width={size} height={size} fill="#ffffff" />
        {grid.map((row, r) =>
          row.map((active, c) =>
            active ? (
              <rect
                key={`${r}-${c}`}
                x={c * cellSize + 0.5}
                y={r * cellSize + 0.5}
                width={cellSize - 1}
                height={cellSize - 1}
                rx={1.5}
                fill="#09090b"
              />
            ) : null
          )
        )}
      </svg>
    </div>
  );
}

// Deterministic demo deposits matching the PostgreSQL `deposits` schema
const DEMO_DEPOSITS = [
  {
    id: 104,
    tx_hash: '0x8f3a9c2d1e4b70a5c8f12e9d4b6a7c8e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c',
    block_number: 21695428,
    from_address: '0x71c7656ec7ab88b098defb751b7401b5f6d8976f',
    amount_wei: '1500000000000000000', // 1.5 ETH
    status: 'CONFIRMED',
    timestamp: '14 mins ago'
  },
  {
    id: 103,
    tx_hash: '0x3e1b7d4c9a2f805e6d1c4b7a9e0f2d5c8b1a4e7f0c3d6a9b2e5f8c1d4a7b0e3f',
    block_number: 21695419,
    from_address: '0x28c6c06298d514db089934071355e5743bf21d60',
    amount_wei: '750000000000000000', // 0.75 ETH
    status: 'CONFIRMED',
    timestamp: '1 hour ago'
  },
  {
    id: 102,
    tx_hash: '0xa9d4e7f2b5c8103e6f9a2d5c8b1e4f7a0d3c6b9e2f5a8c1d4b7e0f3a6c9d2b5e',
    block_number: 21695414,
    from_address: '0x95222290dd7278aa3ddd389cc1e1d165cc4bafe5',
    amount_wei: '250000000000000000', // 0.25 ETH
    status: 'CONFIRMED',
    timestamp: '2 hours ago'
  }
];

// Generate a valid-looking deterministic Ethereum address for Demo Mode
function generateDemoAddress(seedText) {
  const rng = createAddressRng(seedText);
  let addr = '0x';
  const chars = '0123456789abcdef';
  for (let i = 0; i < 40; i++) {
    addr += chars[Math.floor(rng() * 16)];
  }
  return addr;
}

export default function App() {
  // Configuration state
  const [apiUrl, setApiUrl] = useState('http://localhost:3000');
  const [draftApiUrl, setDraftApiUrl] = useState('http://localhost:3000');
  const [demoMode, setDemoMode] = useState(true);
  const [connectionStatus, setConnectionStatus] = useState('demo'); // 'demo' | 'online' | 'offline' | 'checking'

  // Auth / Onboarding state
  const [authTab, setAuthTab] = useState('signup'); // 'signup' | 'lookup'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [lookupUserId, setLookupUserId] = useState('1');
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');

  // Active User Session state
  const [activeUser, setActiveUser] = useState(null);
  // shape: { userId, username, depositAddress, balanceWei, deposits: [] }

  // UI Helpers
  const [copiedKey, setCopiedKey] = useState(null);
  const [lastIndexedBlock, setLastIndexedBlock] = useState(21695428);

  // Subtle live indexer heartbeat simulation in Demo Mode
  useEffect(() => {
    const interval = setInterval(() => {
      setLastIndexedBlock((prev) => prev + 1);
    }, 12000);
    return () => clearInterval(interval);
  }, []);

  // Check backend reachability when switching to Live API mode
  const checkBackendStatus = useCallback(async (urlToTest) => {
    setConnectionStatus('checking');
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      // Probe GET /depositAddress/0 expecting any HTTP response (400/404/200 proves Express is up)
      await fetch(`${urlToTest.replace(/\/+$/, '')}/depositAddress/1`, {
        method: 'GET',
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      setConnectionStatus('online');
    } catch {
      setConnectionStatus('offline');
    }
  }, []);

  useEffect(() => {
    if (demoMode) {
      setConnectionStatus('demo');
    } else {
      checkBackendStatus(apiUrl);
    }
  }, [demoMode, apiUrl, checkBackendStatus]);

  const handleCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setAuthError('Both username and password are required.');
      return;
    }

    setIsLoading(true);
    try {
      if (demoMode) {
        await new Promise((r) => setTimeout(r, 550));
        const demoId = Math.floor(Math.random() * 900) + 100;
        const addr = generateDemoAddress(`${cleanUser}-${demoId}`);
        setActiveUser({
          userId: demoId,
          username: cleanUser,
          depositAddress: addr,
          balanceWei: '2500000000000000000', // 2.5 ETH sum of DEMO_DEPOSITS
          deposits: DEMO_DEPOSITS
        });
        setAuthSuccess('Demo account provisioned with HD wallet deposit address.');
        return;
      }

      const cleanBase = apiUrl.replace(/\/+$/, '');
      const res = await fetch(`${cleanBase}/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password })
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 201 || (res.ok && data.userId)) {
        setConnectionStatus('online');
        setActiveUser({
          userId: data.userId,
          username: cleanUser,
          depositAddress: data.depositAddress || '',
          balanceWei: '0',
          deposits: []
        });
        setAuthSuccess(`Account #${data.userId} created successfully.`);
      } else if (res.status === 400) {
        setAuthError(data.error || 'Invalid signup input (400 Bad Request).');
      } else if (res.status === 409) {
        setAuthError(data.error || 'Username already exists (409 Conflict).');
      } else if (res.status >= 500) {
        setAuthError(data.error || 'Internal server error (500). Check your backend logs.');
      } else {
        setAuthError(data.error || `Unexpected response (${res.status}).`);
      }
    } catch {
      setConnectionStatus('offline');
      setAuthError(
        `Could not reach ${apiUrl}. Ensure your Express server is running with CORS enabled, or switch to Demo Mode.`
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleLookup = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');

    const idNum = Number(lookupUserId);
    if (!Number.isInteger(idNum) || idNum <= 0) {
      setAuthError('Please enter a valid positive integer User ID.');
      return;
    }

    setIsLoading(true);
    try {
      if (demoMode) {
        await new Promise((r) => setTimeout(r, 450));
        const addr = generateDemoAddress(`demo-user-${idNum}`);
        setActiveUser({
          userId: idNum,
          username: `trader_${idNum}`,
          depositAddress: addr,
          balanceWei: '2500000000000000000',
          deposits: DEMO_DEPOSITS
        });
        return;
      }

      const cleanBase = apiUrl.replace(/\/+$/, '');
      const res = await fetch(`${cleanBase}/depositAddress/${idNum}`, {
        method: 'GET'
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.depositAddress) {
        setConnectionStatus('online');
        setActiveUser({
          userId: data.userId ?? idNum,
          username: null,
          depositAddress: data.depositAddress,
          balanceWei: data.balanceWei || '0',
          deposits: []
        });
      } else if (res.status === 400) {
        setAuthError(data.error || 'Invalid User ID format (400).');
      } else if (res.status === 404) {
        setAuthError(data.error || `User ID #${idNum} not found (404).`);
      } else {
        setAuthError(data.error || `Backend returned status ${res.status}.`);
      }
    } catch {
      setConnectionStatus('offline');
      setAuthError(
        `Unable to connect to ${apiUrl}/depositAddress/${idNum}. Switch to Demo Mode to preview the dashboard.`
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = () => {
    setActiveUser(null);
    setAuthError('');
    setAuthSuccess('');
    setPassword('');
  };

  const statusMeta = {
    demo: {
      label: 'API Offline',
      dot: 'bg-cyan-400',
      badge: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300'
    },
    online: {
      label: 'API Online',
      dot: 'bg-emerald-400',
      badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
    },
    offline: {
      label: 'API Offline',
      dot: 'bg-rose-400',
      badge: 'border-rose-500/30 bg-rose-500/10 text-rose-300'
    },
    checking: {
      label: 'Checking...',
      dot: 'bg-amber-400 animate-pulse',
      badge: 'border-amber-500/30 bg-amber-500/10 text-amber-300'
    }
  }[connectionStatus];

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans selection:bg-emerald-500/30 selection:text-emerald-200">
      {/* Subtle top ambient gradient */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.09),transparent_65%)]" />

      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center shadow-lg shadow-emerald-500/20 shrink-0">
              <Layers className="w-5 h-5 text-zinc-950 stroke-[2.5]" />
            </div>
            <div className="truncate">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-white flex items-center gap-2">
                Nexus<span className="text-emerald-400">CEX</span>
                <span className="hidden sm:inline-flex text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
                  ETH Mainnet
                </span>
              </h1>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Connection Status Pill */}
            <div
              className={`hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium ${statusMeta.badge}`}
            >
              <span className={`w-2 h-2 rounded-full ${statusMeta.dot}`} />
              <span>{statusMeta.label}</span>
            </div>

            {/* Demo / Live API Toggle */}
            <button
              type="button"
              onClick={() => {
                setDemoMode((prev) => !prev);
                setAuthError('');
                setAuthSuccess('');
              }}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium transition-colors cursor-pointer"
              title="Toggle between simulated Demo Mode and your local Express backend"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  demoMode ? 'bg-cyan-400' : 'bg-emerald-400'
                }`}
              />
              <span className="text-zinc-200">{demoMode ? 'Demo Mode' : 'Live API'}</span>
            </button>

            {activeUser && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:border-rose-500/40 hover:bg-rose-500/10 text-zinc-300 hover:text-rose-300 text-xs font-medium transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Switch User</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 relative z-10">
        {!activeUser ? (
          /* ====================== AUTH / ONBOARDING VIEW ====================== */
          <div className="max-w-lg mx-auto mt-4 sm:mt-8">
            <div className="text-center mb-8">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-xs text-zinc-400 mb-4">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>HD Wallet Derivation &bull; PostgreSQL Ledger</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Access Your Exchange Account
              </h2>
              <p className="mt-2 text-sm text-zinc-400">
                Create a new account to derive a unique Ethereum deposit address or look up an existing User ID.
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 backdrop-blur-sm shadow-2xl shadow-black/50 overflow-hidden">
              {/* Tabs */}
              <div className="grid grid-cols-2 border-b border-zinc-800 bg-zinc-950/60 p-1.5 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('signup');
                    setAuthError('');
                    setAuthSuccess('');
                  }}
                  className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                    authTab === 'signup'
                      ? 'bg-zinc-800 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <UserPlus className="w-4 h-4 text-emerald-400" />
                  Create Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('lookup');
                    setAuthError('');
                    setAuthSuccess('');
                  }}
                  className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                    authTab === 'lookup'
                      ? 'bg-zinc-800 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Search className="w-4 h-4 text-cyan-400" />
                  Lookup User
                </button>
              </div>

              <div className="p-6 sm:p-8">
                {/* Mode Notice Banner */}
                <div
                  className={`mb-5 px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                    demoMode
                      ? 'bg-cyan-500/10 border-cyan-500/25 text-cyan-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Server className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {demoMode
                        ? 'Demo Mode active — simulated HD wallet & deposit history.'
                        : `Target API: ${apiUrl}`}
                    </span>
                  </div>
                  {!demoMode && (
                    <button
                      type="button"
                      onClick={() => checkBackendStatus(apiUrl)}
                      className="text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                      title="Recheck backend"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          connectionStatus === 'checking' ? 'animate-spin' : ''
                        }`}
                      />
                    </button>
                  )}
                </div>

                {/* Error / Success Alerts */}
                {authError && (
                  <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{authError}</span>
                  </div>
                )}
                {authSuccess && (
                  <div className="mb-5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{authSuccess}</span>
                  </div>
                )}

                {authTab === 'signup' ? (
                  <form onSubmit={handleSignup} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Username
                      </label>
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="e.g. satoshi"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/40 transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Password
                      </label>
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/40 transition-all"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full mt-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-emerald-500/50 text-zinc-950 font-semibold text-sm transition-all shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isLoading ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <UserPlus className="w-4 h-4" />
                      )}
                      {isLoading ? 'Deriving HD Wallet...' : 'Create Account & Generate Address'}
                    </button>
                    <p className="text-[11px] text-center text-zinc-500 font-mono">
                      POST /signup &bull; m/44&apos;/60&apos;/&#123;userId&#125;&apos;/0
                    </p>
                  </form>
                ) : (
                  <form onSubmit={handleLookup} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        User ID
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={lookupUserId}
                        onChange={(e) => setLookupUserId(e.target.value)}
                        placeholder="1"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-mono text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/40 transition-all"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full mt-2 py-2.5 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-cyan-500/50 text-zinc-950 font-semibold text-sm transition-all shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isLoading ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Search className="w-4 h-4" />
                      )}
                      {isLoading ? 'Fetching Address...' : 'Lookup Deposit Address'}
                    </button>
                    <p className="text-[11px] text-center text-zinc-500 font-mono">
                      GET /depositAddress/:userId
                    </p>
                  </form>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* ====================== USER DASHBOARD VIEW ====================== */
          <div className="space-y-6">
            {/* Dashboard Top Grid: Account Summary + Deposit Address Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Account Summary Card */}
              <div className="lg:col-span-5 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 flex flex-col justify-between shadow-xl shadow-black/30">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-5">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                        <Wallet className="w-5 h-5 text-emerald-400" />
                      </div>
                      <div>
                        <p className="text-xs text-zinc-400 font-medium">Account Summary</p>
                        <h3 className="text-sm font-semibold text-white">
                          {activeUser.username ? `@${activeUser.username}` : `User #${activeUser.userId}`}
                        </h3>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-300">
                      ID: #{activeUser.userId}
                    </span>
                  </div>

                  {/* Balance Display */}
                  <div className="p-5 rounded-xl bg-zinc-950/90 border border-zinc-800/90 mb-4">
                    <p className="text-xs uppercase tracking-wider text-zinc-500 font-medium mb-1">
                      ETH Deposit Balance
                    </p>
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="text-3xl sm:text-4xl font-bold tracking-tight text-white font-mono">
                        {formatWeiToEth(activeUser.balanceWei)}
                      </span>
                      <span className="text-base font-semibold text-emerald-400">ETH</span>
                    </div>
                    <p className="mt-2 text-xs font-mono text-zinc-500 break-all">
                      {activeUser.balanceWei} wei
                    </p>
                  </div>
                </div>

                {/* Confirmation Lag Notice */}
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-cyan-500/5 border border-cyan-500/20 text-xs text-cyan-200/90">
                  <Clock className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    Balances are credited automatically by the backend indexer after a{' '}
                    <span className="font-mono font-semibold text-cyan-300">6-block</span>{' '}
                    confirmation lag to guard against chain reorganizations.
                  </p>
                </div>
              </div>

              {/* Dedicated Deposit Address Panel */}
              <div className="lg:col-span-7 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 shadow-xl shadow-black/30">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                  <div>
                    <h3 className="text-base font-semibold text-white">Ethereum Deposit Address</h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Send only native ETH (ERC-20 support coming soon) to this derived address.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] font-medium">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    HD Derived
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
                  {/* QR Visual */}
                  <div className="shrink-0">
                    <AddressQRVisual address={activeUser.depositAddress} size={148} />
                  </div>

                  {/* Address Details & Actions */}
                  <div className="flex-1 w-full space-y-4">
                    <div>
                      <label className="block text-[11px] uppercase tracking-wider text-zinc-500 font-medium mb-1.5">
                        Wallet Address
                      </label>
                      <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 font-mono text-xs sm:text-sm text-emerald-300 break-all leading-relaxed">
                        {activeUser.depositAddress}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleCopy(activeUser.depositAddress, 'address')}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                          copiedKey === 'address'
                            ? 'bg-emerald-500 text-zinc-950 shadow-lg shadow-emerald-500/25'
                            : 'bg-zinc-100 hover:bg-white text-zinc-950'
                        }`}
                      >
                        {copiedKey === 'address' ? (
                          <>
                            <Check className="w-4 h-4" />
                            Copied to Clipboard
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" />
                            Copy Address
                          </>
                        )}
                      </button>

                      <a
                        href={`https://etherscan.io/address/${activeUser.depositAddress}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 text-zinc-300 hover:text-white text-xs font-medium transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Etherscan
                      </a>
                    </div>

                    <p className="text-[11px] font-mono text-zinc-500">
                      Derivation Path: m/44&apos;/60&apos;/{activeUser.userId}&apos;/0
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Indexer Status Widget */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-400" />
                  <h4 className="text-sm font-semibold text-white">Indexer Engine Status</h4>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Syncing (head lag safe)
                </span>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800/80">
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1.5 mb-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                    Confirmations Lag
                  </p>
                  <p className="text-sm font-mono font-semibold text-white">6 blocks</p>
                </div>
                <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800/80">
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1.5 mb-1">
                    <Clock className="w-3.5 h-3.5 text-emerald-400" />
                    Poll Interval
                  </p>
                  <p className="text-sm font-mono font-semibold text-white">12s</p>
                </div>
                <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800/80">
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1.5 mb-1">
                    <Cpu className="w-3.5 h-3.5 text-amber-400" />
                    Batch Size
                  </p>
                  <p className="text-sm font-mono font-semibold text-white">25 blocks</p>
                </div>
                <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800/80">
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1.5 mb-1">
                    <Database className="w-3.5 h-3.5 text-violet-400" />
                    Last Indexed Block
                  </p>
                  <p className="text-sm font-mono font-semibold text-white">
                    #{lastIndexedBlock.toLocaleString()}
                  </p>
                </div>
              </div>
            </div>

            {/* Deposit History / Activity Table */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 overflow-hidden shadow-xl shadow-black/30">
              <div className="px-6 py-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-sm sm:text-base font-semibold text-white">
                    Deposit History &amp; Activity
                  </h3>
                </div>
                <span className="text-xs font-mono text-zinc-500">
                  {activeUser.deposits.length} record{activeUser.deposits.length !== 1 ? 's' : ''}
                </span>
              </div>

              {activeUser.deposits.length === 0 ? (
                <div className="py-14 px-6 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-center mx-auto mb-3">
                    <Database className="w-5 h-5 text-zinc-500" />
                  </div>
                  <p className="text-sm font-medium text-zinc-300">No deposits recorded yet</p>
                  <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
                    Send ETH to your deposit address above. Once indexed past the 6-block confirmation threshold, confirmed transactions will appear here.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-800 bg-zinc-950/60 text-[11px] uppercase tracking-wider text-zinc-500 font-medium">
                        <th className="py-3.5 px-6">Transaction Hash</th>
                        <th className="py-3.5 px-4">Block</th>
                        <th className="py-3.5 px-4">From</th>
                        <th className="py-3.5 px-4 text-right">Amount</th>
                        <th className="py-3.5 px-6 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70 text-xs">
                      {activeUser.deposits.map((dep) => (
                        <tr
                          key={dep.tx_hash}
                          className="hover:bg-zinc-800/30 transition-colors"
                        >
                          <td className="py-4 px-6 font-mono text-zinc-200 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span>{shortenHex(dep.tx_hash, 10, 6)}</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(dep.tx_hash, dep.tx_hash)}
                                className="text-zinc-500 hover:text-emerald-400 transition-colors cursor-pointer"
                                title="Copy tx hash"
                              >
                                {copiedKey === dep.tx_hash ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                          <td className="py-4 px-4 font-mono text-zinc-400 whitespace-nowrap">
                            #{dep.block_number.toLocaleString()}
                          </td>
                          <td className="py-4 px-4 font-mono text-zinc-400 whitespace-nowrap">
                            {shortenHex(dep.from_address, 6, 4)}
                          </td>
                          <td className="py-4 px-4 text-right whitespace-nowrap">
                            <div className="font-mono font-semibold text-emerald-400">
                              +{formatWeiToEth(dep.amount_wei)} ETH
                            </div>
                            <div className="font-mono text-[10px] text-zinc-500">
                              {dep.amount_wei} wei
                            </div>
                          </td>
                          <td className="py-4 px-6 text-right whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] font-medium">
                              <CheckCircle2 className="w-3 h-3" />
                              {dep.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-900 py-5 text-center text-xs text-zinc-600">
        NexusCEX &bull; Express + PostgreSQL + Ethereum Indexer Frontend
      </footer>
    </div>
  );
}