import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Home, DollarSign, Users, Calendar, Info, Menu, X, BookOpen,
  ArrowUp, ArrowDown, CreditCard, Landmark, CheckCheck, FileText, UserPlus,
  Lock, LogIn, LogOut, UserCheck
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import {
  getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged,
  signOut // signOut tetap diimpor untuk potensi penggunaan di masa depan, tapi tidak digunakan untuk role admin
} from 'firebase/auth';
import {
  getFirestore, collection, onSnapshot, query, addDoc, serverTimestamp
} from 'firebase/firestore';

// --- Variabel Global Firebase dari Lingkungan Canvas (MANDATORY) ---
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

// Konfigurasi Admin DUMMY untuk demo
const ADMIN_EMAIL = 'admin@masjidabubakar.com';
const ADMIN_PASSWORD = 'password123'; // Mohon GANTI ini di aplikasi nyata!

const App = () => {
  const [db, setDb] = useState(null);
  const [auth, setAuth] = useState(null);
  const [userId, setUserId] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false); // Status Admin

  const [currentPage, setCurrentPage] = useState('dashboard');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false); // State Modal Login

  // Data State
  const [transactions, setTransactions] = useState([]);
  const [officials, setOfficials] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [information, setInformation] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // 1. Inisialisasi Firebase dan Autentikasi
  useEffect(() => {
    try {
      if (!firebaseConfig.apiKey) {
        throw new Error("Firebase config is missing or invalid.");
      }
      const app = initializeApp(firebaseConfig);
      const firestore = getFirestore(app);
      const userAuth = getAuth(app);

      setDb(firestore);
      setAuth(userAuth);

      const unsubscribe = onAuthStateChanged(userAuth, async (user) => {
        if (!user) {
          if (initialAuthToken) {
            await signInWithCustomToken(userAuth, initialAuthToken);
          } else {
            // Pengguna anonim jika token tidak ada
            await signInAnonymously(userAuth);
          }
        }
        setUserId(userAuth.currentUser?.uid || 'anon_user');
        // Status admin dikelola secara lokal (client-side) karena keterbatasan Firebase di lingkungan ini
        setIsAuthReady(true);
        setLoading(false);
      });

      return () => unsubscribe();
    } catch (e) {
      console.error("Firebase Initialization Error:", e);
      setError("Gagal menginisialisasi aplikasi. Cek konfigurasi.");
      setLoading(false);
    }
  }, [initialAuthToken]);

  // 2. Fetch/Listen Data dari Firestore (onSnapshot)
  useEffect(() => {
    if (!isAuthReady || !db || !userId) return;

    // Helper untuk membuat path koleksi publik
    const publicCollectionPath = (name) => `/artifacts/${appId}/public/data/${name}`;

    const collectionsToListen = [
      { name: 'transactions', setter: setTransactions },
      { name: 'officials', setter: setOfficials },
      { name: 'schedules', setter: setSchedules },
      { name: 'information', setter: setInformation },
    ];

    const unsubscribers = collectionsToListen.map(({ name, setter }) => {
      // Menggunakan Query sederhana tanpa orderBy, sesuai instruksi. Sorting dilakukan di sisi klien.
      const q = query(collection(db, publicCollectionPath(name)));
      return onSnapshot(q, (snapshot) => {
        const dataList = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
          // Konversi Timestamp ke objek Date jika ada
          date: doc.data().date?.toDate ? doc.data().date.toDate() : new Date(),
        }));
        setter(dataList);
      }, (err) => {
        console.error(`Error fetching ${name}:`, err);
        // setError(`Gagal memuat data ${name}.`); // Komentar untuk menghindari overlay error terus-menerus
      });
    });

    return () => unsubscribers.forEach(unsub => unsub());
  }, [isAuthReady, db, userId]);

  // Data Keuangan yang dihitung (Memoized for performance)
  const financeSummary = useMemo(() => {
    const totalMasuk = transactions
      .filter(t => t.type === 'Masuk' && typeof t.amount === 'number')
      .reduce((sum, t) => sum + t.amount, 0);

    const totalKeluar = transactions
      .filter(t => t.type === 'Keluar' && typeof t.amount === 'number')
      .reduce((sum, t) => sum + t.amount, 0);

    const sisaSaldo = totalMasuk - totalKeluar;

    // Urutkan riwayat transaksi terbaru dulu
    const history = [...transactions].sort((a, b) => b.date.getTime() - a.date.getTime());

    return { totalMasuk, totalKeluar, sisaSaldo, history };
  }, [transactions]);

  // Informasi terbaru untuk Dashboard
  const latestInfo = useMemo(() => {
    return [...information]
      .sort((a, b) => b.date.getTime() - a.date.getTime())
      .slice(0, 3);
  }, [information]);

  // Handler Navigasi
  const navigate = (page) => {
    setCurrentPage(page);
    setIsMenuOpen(false);
  };

  const NavItem = ({ page, icon: Icon, label, action }) => (
    <button
      onClick={action ? action : () => navigate(page)}
      className={`flex items-center p-3 w-full rounded-lg transition-all ${
        currentPage === page && !action
          ? 'bg-green-700 text-white shadow-lg'
          : 'text-gray-700 hover:bg-gray-100 hover:text-green-700'
      } ${action ? 'bg-red-50 hover:bg-red-100 text-red-600' : ''}`}
    >
      <Icon className="w-5 h-5 mr-3" />
      <span className="font-medium">{label}</span>
    </button>
  );

  // Handler Logout
  const handleLogout = () => {
    // Logout Admin hanya menghapus status role admin (client-side)
    // Tidak perlu memanggil signOut dari Firebase karena kita hanya mengelola role aplikasi
    setIsAdmin(false);
  };

  const NavList = () => (
    <nav className="flex flex-col space-y-2">
      <NavItem page="dashboard" icon={Home} label="Dashboard" />
      <NavItem page="finance" icon={DollarSign} label="Keuangan" />
      <NavItem page="structure" icon={Users} label="Struktur Pengurus" />
      <NavItem page="schedule" icon={Calendar} label="Jadwal Petugas Jumat" />
      <NavItem page="information" icon={Info} label="Informasi Masjid" />

      <div className="pt-4 border-t mt-4">
        {isAdmin ? (
          <NavItem
            page="logout"
            icon={LogOut}
            label="Logout Admin"
            action={handleLogout}
          />
        ) : (
          <NavItem
            page="login"
            icon={Lock}
            label="Login Admin"
            action={() => setIsLoginModalOpen(true)}
          />
        )}
      </div>

    </nav>
  );

  // Komponen Helper
  const Card = ({ title, value, icon: Icon, colorClass = 'bg-white', unit = 'Rp' }) => (
    <div className={`p-5 rounded-xl shadow-lg flex items-center justify-between ${colorClass} text-gray-900 border border-gray-100`}>
      <div>
        <p className="text-sm font-semibold text-gray-500 uppercase">{title}</p>
        <p className="text-2xl font-bold mt-1">
          {unit} {value.toLocaleString('id-ID')}
        </p>
      </div>
      <Icon className="w-8 h-8 text-green-600 opacity-70" />
    </div>
  );

  const SectionTitle = ({ title, icon: Icon, className = '' }) => (
    <h2 className={`text-2xl font-bold mb-6 text-gray-800 border-b pb-2 flex items-center ${className}`}>
      <Icon className="w-6 h-6 mr-3 text-green-600" />
      {title}
    </h2>
  );

  const LoadingSpinner = () => (
    <div className="flex justify-center items-center h-full min-h-[200px]">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-green-700"></div>
      <p className="ml-3 text-gray-600">Memuat data...</p>
    </div>
  );

  // --- Modal Login Admin ---
  const LoginModal = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loginError, setLoginError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleLogin = (e) => {
      e.preventDefault();
      
      setIsSubmitting(true);
      setLoginError('');

      // Karena Firebase Auth provider mungkin tidak diaktifkan (menyebabkan error "auth/operation-not-allowed"), 
      // kita akan menggunakan pemeriksaan sandi sederhana di sisi klien untuk mengaktifkan role admin.
      if (email === ADMIN_EMAIL && password === ADMIN_PASSWORD) {
        setIsAdmin(true); // Aktifkan mode Admin
        setIsLoginModalOpen(false);
      } else {
        setLoginError('Email atau kata sandi salah. Gunakan kredensial Demo.');
      }
      
      setIsSubmitting(false);
    };

    if (!isLoginModalOpen) return null;

    return (
      <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
          <div className="flex justify-between items-center border-b pb-3 mb-4">
            <h3 className="text-xl font-bold text-gray-800 flex items-center">
              <Lock className="w-5 h-5 mr-2 text-green-600" /> Akses Admin
            </h3>
            <button onClick={() => setIsLoginModalOpen(false)} className="text-gray-400 hover:text-gray-600">
              <X className="w-6 h-6" />
            </button>
          </div>
          <p className="text-sm text-red-600 mb-4 bg-red-50 p-2 rounded-lg">
             Mode Demo: Email: **{ADMIN_EMAIL}**, Pass: **{ADMIN_PASSWORD}**
          </p>
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 p-2 border"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">Kata Sandi</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 p-2 border"
                required
              />
            </div>
            {loginError && (
              <p className="text-sm text-red-500">{loginError}</p>
            )}
            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white ${
                isSubmitting ? 'bg-green-400 cursor-not-allowed' : 'bg-green-600 hover:bg-green-700'
              } focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 transition duration-150`}
            >
              {isSubmitting ? 'Verifikasi...' : 'Login'}
            </button>
          </form>
        </div>
      </div>
    );
  };

  // --- Halaman Dashboard ---
  const DashboardPage = () => (
    <div className="space-y-8">
      <SectionTitle title="Selamat Datang di DKM Masjid Abu Bakar Asshidiq" icon={Landmark} />

      {/* Ringkasan Keuangan Singkat */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <Card
          title="Sisa Saldo Kas"
          value={financeSummary.sisaSaldo}
          icon={CreditCard}
          colorClass="bg-green-50"
        />
        <Card
          title="Total Kas Masuk"
          value={financeSummary.totalMasuk}
          icon={ArrowUp}
          colorClass="bg-blue-50"
        />
        <Card
          title="Total Kas Keluar"
          value={financeSummary.totalKeluar}
          icon={ArrowDown}
          colorClass="bg-red-50"
        />
      </div>

      {/* Informasi Terbaru */}
      <SectionTitle title="3 Informasi Terbaru" icon={BookOpen} />
      {latestInfo.length > 0 ? (
        <div className="space-y-4">
          {latestInfo.map((info, index) => (
            <div key={info.id} className="p-4 bg-white rounded-xl shadow-md border-l-4 border-green-600">
              <p className="text-sm text-gray-500">{new Date(info.date).toLocaleDateString('id-ID')}</p>
              <h3 className="text-lg font-semibold text-gray-800 mt-1">{info.title}</h3>
              <p className="text-gray-600 line-clamp-2 mt-1">{info.content}</p>
              <button
                onClick={() => navigate('information')}
                className="mt-2 text-green-600 hover:text-green-800 text-sm font-medium"
              >
                Baca Selengkapnya &rarr;
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-4 bg-yellow-50 text-yellow-700 rounded-lg">
          Tidak ada informasi terbaru.
        </div>
      )}

    </div>
  );

  // --- Halaman Keuangan ---
  const FinancePage = () => {
    const { totalMasuk, totalKeluar, sisaSaldo, history } = financeSummary;

    return (
      <div className="space-y-8">
        <SectionTitle title={`Laporan Keuangan DKM Masjid ${isAdmin ? '(Admin)' : ''}`} icon={DollarSign} />

        {/* Ringkasan Saldo */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card
            title="Sisa Saldo (Saat Ini)"
            value={sisaSaldo}
            icon={CreditCard}
            colorClass="bg-green-100/70"
          />
          <Card
            title="Total Kas Masuk"
            value={totalMasuk}
            icon={ArrowUp}
            colorClass="bg-blue-100/70"
          />
          <Card
            title="Total Kas Keluar"
            value={totalKeluar}
            icon={ArrowDown}
            colorClass="bg-red-100/70"
          />
        </div>

        {/* Riwayat Transaksi */}
        <SectionTitle title="Riwayat Transaksi" icon={FileText} />
        <div className="bg-white rounded-xl shadow-lg overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Tanggal</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Deskripsi</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Jenis</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Jumlah (Rp)</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {history.length > 0 ? (
                history.map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {new Date(t.date).toLocaleDateString('id-ID')}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-700 max-w-xs">{t.description}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold">
                      <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                        t.type === 'Masuk' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                      }`}>
                        {t.type}
                      </span>
                    </td>
                    <td className={`px-6 py-4 whitespace-nowrap text-right text-sm font-medium ${
                        t.type === 'Masuk' ? 'text-green-600' : 'text-red-600'
                      }`}>
                      {t.amount.toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="4" className="px-6 py-4 text-center text-gray-500">
                    Tidak ada riwayat transaksi.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {/* Formulir hanya muncul jika Admin sudah login */}
        {isAdmin && <AddTransactionForm db={db} appId={appId} />}
      </div>
    );
  };

  // Komponen Formulir Tambah Transaksi
  const AddTransactionForm = ({ db, appId }) => {
    const [description, setDescription] = useState('');
    const [amount, setAmount] = useState('');
    const [type, setType] = useState('Masuk');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [message, setMessage] = useState('');

    const handleSubmit = async (e) => {
      e.preventDefault();
      if (!db || !description || !amount || isSubmitting) return;

      const numericAmount = parseFloat(amount);
      if (isNaN(numericAmount) || numericAmount <= 0) {
        setMessage({ type: 'error', text: 'Jumlah harus berupa angka positif.' });
        return;
      }

      setIsSubmitting(true);
      setMessage('');
      try {
        await addDoc(collection(db, `/artifacts/${appId}/public/data/transactions`), {
          description,
          amount: numericAmount,
          type,
          date: serverTimestamp(),
        });
        setMessage({ type: 'success', text: 'Transaksi berhasil ditambahkan!' });
        setDescription('');
        setAmount('');
        setType('Masuk');
      } catch (error) {
        console.error("Error adding document: ", error);
        setMessage({ type: 'error', text: `Gagal menambahkan transaksi: ${error.message}` });
      } finally {
        setIsSubmitting(false);
        setTimeout(() => setMessage(''), 5000);
      }
    };

    return (
      <div className="mt-8 p-6 bg-white rounded-xl shadow-lg border border-gray-100">
        <h3 className="text-xl font-semibold mb-4 text-gray-800 flex items-center">
          <UserPlus className="w-5 h-5 mr-2 text-green-600" /> Input Transaksi (Khusus Admin)
        </h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">Jenis Kas</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 p-2 border"
              required
            >
              <option value="Masuk">Kas Masuk</option>
              <option value="Keluar">Kas Keluar</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">Deskripsi</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 p-2 border"
              placeholder="Contoh: Donasi Jum'at, Pembelian Sound System"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">Jumlah (Rp)</label>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 p-2 border"
              placeholder="100000"
              min="1"
              required
            />
          </div>
          <button
            type="submit"
            disabled={isSubmitting || !db}
            className={`w-full py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white ${
              isSubmitting || !db ? 'bg-green-400 cursor-not-allowed' : 'bg-green-600 hover:bg-green-700'
            } focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 transition duration-150`}
          >
            {isSubmitting ? 'Memproses...' : 'Simpan Transaksi'}
          </button>
        </form>
        {message && (
          <div className={`mt-3 p-3 text-sm rounded-md ${
            message.type === 'success' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
          }`}>
            {message.text}
          </div>
        )}
      </div>
    );
  };

  // --- Halaman Struktur Pengurus ---
  const StructurePage = () => {
    // Kelompokkan pengurus berdasarkan jabatan, atau tampilkan sesuai urutan
    const sortedOfficials = useMemo(() => {
        return [...officials].sort((a, b) => (a.order || Infinity) - (b.order || Infinity) || a.position.localeCompare(b.position));
    }, [officials]);

    return (
      <div className="space-y-8">
        <SectionTitle title="Struktur Pengurus DKM Masjid Abu Bakar Asshidiq" icon={Users} />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {sortedOfficials.length > 0 ? (
            sortedOfficials.map((p) => (
              <div key={p.id} className="p-5 bg-white rounded-xl shadow-lg flex flex-col items-center text-center border-t-4 border-green-600 transition duration-300 hover:shadow-xl">
                <div className="w-16 h-16 bg-gray-200 rounded-full flex items-center justify-center text-green-600 mb-3">
                  <UserPlus className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-bold text-gray-900">{p.name}</h3>
                <p className="text-sm font-medium text-green-700 mt-1 px-3 py-1 bg-green-100 rounded-full">{p.position}</p>
              </div>
            ))
          ) : (
            <div className="col-span-3 p-4 bg-yellow-50 text-yellow-700 rounded-lg">
              Data struktur pengurus belum tersedia.
            </div>
          )}
        </div>
        {/* Jika ingin ada form edit untuk admin, bisa diletakkan di sini */}
        {/* {isAdmin && <AdminEditForm collectionName="officials" title="Edit Pengurus" db={db} appId={appId} />} */}
      </div>
    );
  };

  // --- Halaman Jadwal Petugas Jumat ---
  const SchedulePage = () => {
    // Urutkan jadwal
    const sortedSchedules = useMemo(() => {
        return [...schedules].sort((a, b) => {
            // Asumsi format date string bisa dibandingkan (misal: "2025-11-21")
            if (a.date && b.date) {
                return a.date.localeCompare(b.date);
            }
            return 0;
        });
    }, [schedules]);

    return (
      <div className="space-y-8">
        <SectionTitle title={`Jadwal Petugas Shalat Jumat ${isAdmin ? '(Admin)' : ''}`} icon={Calendar} />

        <div className="bg-white rounded-xl shadow-lg overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Tanggal</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Imam</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Khotib</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Muadzin</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Bilal</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {sortedSchedules.length > 0 ? (
                sortedSchedules.map((s) => (
                  <tr key={s.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{s.date}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{s.imam}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{s.khotib}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{s.muadzin}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{s.bilal}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" className="px-6 py-4 text-center text-gray-500">
                    Jadwal Petugas Jumat belum tersedia.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {/* Formulir Jadwal hanya muncul jika Admin sudah login */}
        {isAdmin && <AddScheduleForm db={db} appId={appId} />}
      </div>
    );
  };

  // Komponen Formulir Tambah Jadwal (Admin)
  const AddScheduleForm = ({ db, appId }) => {
    const [date, setDate] = useState('');
    const [imam, setImam] = useState('');
    const [khotib, setKhotib] = useState('');
    const [muadzin, setMuadzin] = useState('');
    const [bilal, setBilal] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [message, setMessage] = useState('');

    const handleSubmit = async (e) => {
      e.preventDefault();
      if (!db || !date || isSubmitting) return;

      setIsSubmitting(true);
      setMessage('');
      try {
        await addDoc(collection(db, `/artifacts/${appId}/public/data/schedules`), {
          date,
          imam: imam || 'TBA',
          khotib: khotib || 'TBA',
          muadzin: muadzin || 'TBA',
          bilal: bilal || 'TBA',
        });
        setMessage({ type: 'success', text: 'Jadwal berhasil ditambahkan!' });
        setDate(''); setImam(''); setKhotib(''); setMuadzin(''); setBilal('');
      } catch (error) {
        console.error("Error adding schedule: ", error);
        setMessage({ type: 'error', text: `Gagal menambahkan jadwal: ${error.message}` });
      } finally {
        setIsSubmitting(false);
        setTimeout(() => setMessage(''), 5000);
      }
    };

    return (
      <div className="mt-8 p-6 bg-white rounded-xl shadow-lg border border-gray-100">
        <h3 className="text-xl font-semibold mb-4 text-gray-800 flex items-center">
          <Calendar className="w-5 h-5 mr-2 text-green-600" /> Tambah Jadwal Baru (Khusus Admin)
        </h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">Tanggal (YYYY-MM-DD)</label>
            <input
              type="text"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 p-2 border"
              placeholder="Contoh: 2025-12-25 (Pastikan formatnya konsisten)"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700">Imam</label>
              <input type="text" value={imam} onChange={(e) => setImam(e.target.value)} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 border" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">Khotib</label>
              <input type="text" value={khotib} onChange={(e) => setKhotib(e.target.value)} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 border" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">Muadzin</label>
              <input type="text" value={muadzin} onChange={(e) => setMuadzin(e.target.value)} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 border" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">Bilal</label>
              <input type="text" value={bilal} onChange={(e) => setBilal(e.target.value)} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm p-2 border" />
            </div>
          </div>
          <button
            type="submit"
            disabled={isSubmitting || !db}
            className={`w-full py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white ${
              isSubmitting || !db ? 'bg-green-400 cursor-not-allowed' : 'bg-green-600 hover:bg-green-700'
            } focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 transition duration-150`}
          >
            {isSubmitting ? 'Memproses...' : 'Simpan Jadwal'}
          </button>
        </form>
        {message && (
          <div className={`mt-3 p-3 text-sm rounded-md ${
            message.type === 'success' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
          }`}>
            {message.text}
          </div>
        )}
      </div>
    );
  };

  // --- Halaman Informasi Masjid ---
  const InformationPage = () => {
    const sortedInformation = useMemo(() => {
      return [...information].sort((a, b) => b.date.getTime() - a.date.getTime());
    }, [information]);

    return (
      <div className="space-y-8">
        <SectionTitle title={`Kumpulan Informasi dan Pengumuman Masjid ${isAdmin ? '(Admin)' : ''}`} icon={Info} />

        {isAdmin && <AddInformationForm db={db} appId={appId} />}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {sortedInformation.length > 0 ? (
            sortedInformation.map((info) => (
              <div key={info.id} className="p-6 bg-white rounded-xl shadow-lg border-l-8 border-green-600 transition duration-300 hover:shadow-xl">
                <p className="text-xs font-medium text-green-700 mb-1">{new Date(info.date).toLocaleDateString('id-ID', {
                    year: 'numeric', month: 'long', day: 'numeric',
                })}</p>
                <h3 className="text-xl font-bold text-gray-900 mb-2">{info.title}</h3>
                <p className="text-gray-700 whitespace-pre-wrap">{info.content}</p>
              </div>
            ))
          ) : (
            <div className="col-span-2 p-4 bg-yellow-50 text-yellow-700 rounded-lg">
              Belum ada informasi yang dipublikasikan.
            </div>
          )}
        </div>
      </div>
    );
  };

  // Komponen Formulir Tambah Informasi (Admin)
  const AddInformationForm = ({ db, appId }) => {
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [message, setMessage] = useState('');

    const handleSubmit = async (e) => {
      e.preventDefault();
      if (!db || !title || !content || isSubmitting) return;

      setIsSubmitting(true);
      setMessage('');
      try {
        await addDoc(collection(db, `/artifacts/${appId}/public/data/information`), {
          title,
          content,
          date: serverTimestamp(),
        });
        setMessage({ type: 'success', text: 'Informasi berhasil ditambahkan!' });
        setTitle(''); setContent('');
      } catch (error) {
        console.error("Error adding information: ", error);
        setMessage({ type: 'error', text: `Gagal menambahkan informasi: ${error.message}` });
      } finally {
        setIsSubmitting(false);
        setTimeout(() => setMessage(''), 5000);
      }
    };

    return (
      <div className="mb-8 p-6 bg-green-50 rounded-xl shadow-lg border border-green-200">
        <h3 className="text-xl font-semibold mb-4 text-green-800 flex items-center">
          <BookOpen className="w-5 h-5 mr-2" /> Publikasi Informasi Baru (Khusus Admin)
        </h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">Judul</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 p-2 border"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">Konten Pengumuman</label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 p-2 border min-h-[100px]"
              required
            />
          </div>
          <button
            type="submit"
            disabled={isSubmitting || !db}
            className={`w-full py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white ${
              isSubmitting || !db ? 'bg-green-400 cursor-not-allowed' : 'bg-green-600 hover:bg-green-700'
            } focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 transition duration-150`}
          >
            {isSubmitting ? 'Mempublikasikan...' : 'Publikasikan Informasi'}
          </button>
        </form>
        {message && (
          <div className={`mt-3 p-3 text-sm rounded-md ${
            message.type === 'success' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
          }`}>
            {message.text}
          </div>
        )}
      </div>
    );
  };


  // Render Halaman Berdasarkan State
  const renderPage = () => {
    if (loading) return <LoadingSpinner />;
    if (error) return <div className="p-4 text-red-700 bg-red-100 rounded-lg">{error}</div>;

    switch (currentPage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'finance':
        return <FinancePage />;
      case 'structure':
        return <StructurePage />;
      case 'schedule':
        return <SchedulePage />;
      case 'information':
        return <InformationPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <div className="flex h-screen bg-gray-50 font-sans">
      {/* Sidebar (Desktop) */}
      <aside className="hidden lg:block w-72 bg-white shadow-xl p-6 flex-shrink-0">
        <div className="flex items-center mb-6 border-b pb-4">
          <CheckCheck className="w-8 h-8 text-green-600" />
          <h1 className="text-xl font-extrabold ml-3 text-gray-900">DKM Abu Bakar</h1>
        </div>
        {isAdmin && (
            <div className="flex items-center justify-center p-3 mb-4 bg-green-100 rounded-lg border border-green-300">
                <UserCheck className="w-5 h-5 mr-2 text-green-700" />
                <span className="text-sm font-semibold text-green-800">Mode Admin Aktif</span>
            </div>
        )}
        <NavList />
        <div className="absolute bottom-6 w-full pr-12">
            <p className="text-xs text-gray-400 truncate">ID Pengguna: {userId}</p>
            <p className="text-xs text-gray-400">ID Aplikasi: {appId}</p>
        </div>
      </aside>

      {/* Konten Utama */}
      <main className="flex-1 overflow-y-auto">
        {/* Header (Mobile & Desktop) */}
        <header className="bg-white shadow-md p-4 lg:p-6 sticky top-0 z-10 flex justify-between items-center">
          <div className="flex items-center">
            <h2 className="text-xl font-semibold text-gray-800 hidden lg:block">
              {currentPage === 'dashboard' ? 'Dashboard Utama' :
               currentPage === 'finance' ? 'Halaman Keuangan' :
               currentPage === 'structure' ? 'Struktur Pengurus' :
               currentPage === 'schedule' ? 'Jadwal Petugas' :
               'Informasi Masjid'}
            </h2>
            <div className="lg:hidden flex items-center">
              <CheckCheck className="w-6 h-6 text-green-600" />
              <span className="text-lg font-bold ml-2">DKM</span>
            </div>
          </div>
          <div className="flex items-center">
             {isAdmin && (
                <span className="hidden sm:inline-block text-sm font-semibold text-green-800 bg-green-100 px-3 py-1 rounded-full mr-4">
                    Admin
                </span>
             )}
             {/* Tombol Menu Mobile */}
             <button
               className="lg:hidden p-2 text-gray-700 hover:text-green-700 rounded-lg"
               onClick={() => setIsMenuOpen(!isMenuOpen)}
             >
               {isMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
             </button>
          </div>
        </header>

        {/* Overlay dan Menu Mobile */}
        {isMenuOpen && (
          <div className="fixed inset-0 z-20 lg:hidden">
            <div
              className="absolute inset-0 bg-gray-600 opacity-75"
              onClick={() => setIsMenuOpen(false)}
            ></div>
            <div className="absolute right-0 top-0 w-64 h-full bg-white p-6 shadow-2xl">
              <div className="flex justify-end mb-8">
                <button
                  className="p-1 text-gray-700 hover:text-green-700"
                  onClick={() => setIsMenuOpen(false)}
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
              {isAdmin && (
                  <div className="flex items-center justify-center p-3 mb-4 bg-green-100 rounded-lg border border-green-300">
                      <UserCheck className="w-5 h-5 mr-2 text-green-700" />
                      <span className="text-sm font-semibold text-green-800">Mode Admin Aktif</span>
                  </div>
              )}
              <NavList />
              <p className="text-xs text-gray-400 mt-6">ID Aplikasi: {appId}</p>
            </div>
          </div>
        )}

        {/* Modal Login */}
        <LoginModal />

        {/* Konten Halaman */}
        <div className="p-4 lg:p-8">
          {renderPage()}
        </div>
      </main>
    </div>
  );
};

export default App;
