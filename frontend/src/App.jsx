

import { useEffect, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import "./App.css";

const API = import.meta.env.VITE_API_URL || "https://app-investissement-api.onrender.com";

function App() {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("invest_user")) || null;
    } catch {
      return null;
    }
  });

  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showRegister, setShowRegister] = useState(false);
  const [registrationSuccess, setRegistrationSuccess] = useState(() =>
    window.location.pathname === "/inscription-reussie" &&
    sessionStorage.getItem("registration_success") === "yes"
  );
  const [fullname, setFullname] = useState("");
  const [registerPhone, setRegisterPhone] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [amount, setAmount] = useState("");
  const [selectedTier, setSelectedTier] = useState("P1");
  const [investmentRates, setInvestmentRates] = useState(null);
  const [investments, setInvestments] = useState([]);
  const [referralCount, setReferralCount] = useState(0);
  const [availableProfit, setAvailableProfit] = useState(0);
  const [profitHistory, setProfitHistory] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [language, setLanguage] = useState(() => {
    const savedLanguage = localStorage.getItem("invest_language");
    return ["ha", "fr", "ar"].includes(savedLanguage) ? savedLanguage : "fr";
  });
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [activePage, setActivePageState] = useState("home");
  const [pageHistory, setPageHistory] = useState([]);

  const activePageRef = useRef(activePage);
  const pageHistoryRef = useRef(pageHistory);

  activePageRef.current = activePage;
  pageHistoryRef.current = pageHistory;

  function setActivePage(page) {
    if (page === activePageRef.current) return;

    setMessage("");
    const nextHistory = [...pageHistoryRef.current, activePageRef.current];
    pageHistoryRef.current = nextHistory;
    setPageHistory(nextHistory);
    activePageRef.current = page;
    setActivePageState(page);
    window.history.pushState({ appPage: page }, "", `#${page}`);
  }

  function goBack() {
    setMessage("");

    const previousPages = [...pageHistoryRef.current];

    if (previousPages.length > 0) {
      const previousPage = previousPages.pop();
      pageHistoryRef.current = previousPages;
      activePageRef.current = previousPage;
      setPageHistory(previousPages);
      setActivePageState(previousPage);
    } else {
      pageHistoryRef.current = [];
      activePageRef.current = "home";
      setPageHistory([]);
      setActivePageState("home");
    }
  }

  useEffect(() => {
    function handleBrowserBack() {
      goBack();
    }

    window.addEventListener("popstate", handleBrowserBack);

    let listener;
    let cancelled = false;

    CapacitorApp.addListener("backButton", () => {
      if (
        activePageRef.current !== "home" ||
        pageHistoryRef.current.length > 0
      ) {
        goBack();
      } else {
        CapacitorApp.exitApp();
      }
    }).then((result) => {
      if (cancelled) {
        result.remove();
      } else {
        listener = result;
      }
    }).catch((error) => {
      console.error("Back button listener error:", error);
    });

    return () => {
      cancelled = true;
      window.removeEventListener("popstate", handleBrowserBack);
      if (listener) listener.remove();
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");

    if (ref) {
      setReferralCode(ref.toUpperCase());
      setShowRegister(true);
    }
  }, []);

  const [transactionSearch, setTransactionSearch] = useState("");
  const [depositAmount, setDepositAmount] = useState("2000");
  const [depositMethod, setDepositMethod] = useState("nita");
  const [depositStep, setDepositStep] = useState(1);
const [depositReceipt, setDepositReceipt] = useState(null);

  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawMethod, setWithdrawMethod] = useState("mobile_money");
  const [accountNumber, setAccountNumber] = useState("");
  const [withdrawals, setWithdrawals] = useState([]);
  const [withdrawalEligibility, setWithdrawalEligibility] = useState(null);

  const [loginMode, setLoginMode] = useState(() =>
    window.location.pathname === "/admin" ? "admin" : "user"
  );
  const [adminPassword, setAdminPassword] = useState("");
  const [adminPage, setAdminPage] = useState("home");
  const [adminToken, setAdminToken] = useState("");
  const [adminOverview, setAdminOverview] = useState(null);
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminWithdrawals, setAdminWithdrawals] = useState([]);
  const [adminDeposits, setAdminDeposits] = useState([]);
  const [userSearch, setUserSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState(null);
  const [selectedHistory, setSelectedHistory] = useState([]);
  const [adminSettings, setAdminSettings] = useState({
    min_investment: "2000",
    max_investment: "1000000",
    profit_rate: "0",
    profit_period: "monthly",
    p1_profit_rate: "0",
    p2_profit_rate: "0",
    p3_profit_rate: "0",
    nita_name: "",
    nita_account: "",
    amana_name: "",
    amana_account: "",
    nita_enabled: "1",
    amana_enabled: "1",
  });
  const words = {
    fr: {
      dashboard: "Tableau de bord",
      welcome: "Bienvenue",
      phone: "Numéro de téléphone",
      password: "Mot de passe",
      login: "Connexion",
      capital: "Capital total",
      invested: "Montant investi",
      profit: "Profit simulé",
      add: "Investir",
      amount: "Entrez le montant",
      minimum: "Minimum : 2 000 FCFA",
      submit: "Enregistrer",
      history: "Historique des investissements",
      empty: "Aucun investissement",
      logout: "Déconnexion",
      notice: "Données de démonstration uniquement",
      admin: "Espace Admin",
      adminLogin: "Connexion Admin",
      adminPassword: "Mot de passe Admin",
      users: "Utilisateurs",
      totalInvestments: "Nombre d'investissements",
      totalCapital: "Capital de démonstration",
      userList: "Liste des utilisateurs",
      viewHistory: "Voir l'historique",
      back: "Retour",
      adminLogout: "Déconnexion Admin",
      noUsers: "Aucun utilisateur",
      searchUsers: "Rechercher par nom ou téléphone",
      noResults: "Aucun utilisateur trouvé",
      count: "Investissements",
      withdrawal: "Demande de retrait",
      withdrawAmount: "Montant demandé",
      method: "Mode de réception",
      nita: "nita",
      amana: "amana",
      accountNumber: "Numéro de compte ou téléphone",
      requestWithdrawal: "Envoyer la demande",
      withdrawalHistory: "Historique des retraits",
      pending: "En attente",
      approved: "Approuvé",
      rejected: "Refusé",
      noWithdrawals: "Aucune demande de retrait",
      adminWithdrawals: "Demandes de retrait",
      approve: "Approuver",
      reject: "Refuser",
      noRequests: "Aucune demande",
      deposit: "Dépôt",
      investTitle: "Investissement",
      oldInvestment: "Ancien investissement",
      historyFormula: "Formule",
      historyDuration: "Durée",
      historyRate: "Taux hebdomadaire",
      historyMaturity: "Échéance",
      historyDate: "Date",
      withdrawTitle: "Retrait",
      searchTitle: "Recherche",
      communityTitle: "Communauté",
      profileTitle: "Profil",
      settingsTitle: "Paramètres",
      language: "Langue",
      home: "Accueil",
      historyNav: "Historique",
      profileNav: "Profil",
      settingsNav: "Paramètres",
      appUpdateTitle: "Nouvelle version",
      appUpdateDescription: "Télécharger la nouvelle version Android.",
      downloadApk: "Télécharger l’APK",
      depositIntro: "Ajoutez de l'argent à votre compte.",
      depositAmount: "Montant à déposer",
      choosePayment: "Choisissez le moyen de paiement",
      chooseReceipt: "Choisir un reçu de paiement",
      continue: "Continuer",
      searchPlaceholder: "Rechercher un montant ou un numéro de compte...",
      investmentExample: "Exemple de calcul d'investissement",      totalBalance: "Solde total de votre compte",
      dashboardSubtitle: "Tableau de bord de votre compte",
      accountActions: "Actions de votre compte",
      paymentChosen: "Mode de paiement choisi",
      amountEntered: "Montant saisi",
      example: "Exemple",
      principal: "Capital investi",
      example20: "Simulation de 20 %",
      exampleTotal: "Total simulé",
      testCalculation: "Ce calcul est une simulation uniquement. Aucun bénéfice n'est garanti.",
      withdrawEligibility: "Éligibilité au retrait",
      withdrawMinimum: "Retrait minimum : 1 000 FCFA",
      waitingTime: "Délai d'attente :",
      days: "jours",
      eligibleDate: "Date d'éligibilité :",
      waitingComplete: "Le délai d'attente est terminé.",
      waitingIncomplete: "Le délai d'attente n'est pas encore terminé.",
      noInvestmentData: "Aucune donnée d'investissement disponible.",
      foundInvestments: "Investissements trouvés",
      withdrawalRequests: "Demandes de retrait",
      receiverNumber: "Numéro de réception :",
      paymentMethodLabel: "Mode de réception :",
      statusLabelText: "Statut :",
      waitingAdmin: "Votre demande attend la vérification de l'administrateur.",
      withdrawApproved: "Votre demande est approuvée. En attente du transfert.",
      withdrawPaid: "Le paiement a été envoyé. Vérifiez votre compte.",
      withdrawRejected: "Votre demande a été refusée. Contactez l'administrateur.",
      unknownStatus: "Statut de demande inconnu.",
      communityIntro: "Rejoignez la communauté APP INVESTISSEMENT.",
      whatsappInfo: "Le lien du groupe WhatsApp sera ajouté après la finalisation de l'application.",
      telegramInfo: "Suivez notre canal officiel pour recevoir les annonces et les actualités de l’application.",
      telegramJoin: "Rejoindre le canal Telegram",
      comingSoon: "Lien bientôt disponible",
      adminSettingsTitle: "Paramètres de APP INVESTISSEMENT",
      investmentLimits: "Limites d'investissement",
      minInvestmentLabel: "Investissement minimum (FCFA)",
      maxInvestmentLabel: "Investissement maximum (FCFA)",
      profitSettings: "Paramètres de rendement",
      profitRateLabel: "Taux de rendement (%)",
      profitPeriodLabel: "Période de calcul du rendement",
      monthly: "Chaque mois",
      quarterly: "Tous les 3 mois",
      annually: "Chaque année",
      enableNita: "Activer le paiement NITA",
      nitaDetails: "Informations NITA",
      nitaAccountName: "Nom du titulaire du compte NITA",
      nitaAccountNumber: "Numéro du compte NITA",
      enableAmana: "Activer le paiement AMANA",
      amanaDetails: "Informations AMANA",
      amanaAccountName: "Nom du titulaire du compte AMANA",
      amanaAccountNumber: "Numéro du compte AMANA",
      saveSettings: "Enregistrer les paramètres",
      adminHome: "Accueil",
      adminUsers: "Utilisateurs",
      adminDeposits: "Demandes de dépôt",
      adminWithdrawals: "Demandes de retrait",
      adminInvestments: "Investissements",
      adminReports: "Rapports",
      depositRequests: "Demandes de dépôt",
      noDepositRequests: "Aucune demande de dépôt pour le moment.",
      phoneLabel: "Numéro de téléphone",
      amountLabel: "Montant",
      paymentMethod: "Mode de paiement",
      requestDate: "Date de la demande",
      receiptLabel: "Reçu",
      receiptUploaded: "Reçu téléversé",
      noReceipt: "Aucun reçu",
      viewReceipt: "Voir le reçu",
      approveAction: "Approuver",
      rejectAction: "Refuser",
      markPaid: "Paiement effectué",
      adminSettings: "Paramètres",
      register: "Inscription",
      createAccount: "Créer un nouveau compte",
      fullName: "Nom complet",
      referralCode: "Code de parrainage (facultatif)",
      backToLogin: "Retour à la connexion",
      yourReferralCode: "Votre code de parrainage",
      fileChosen: 'Fichier sélectionné',
      choosePlan: 'Choisissez votre formule d’investissement :',
      planP1: 'P1 — 7 jours',
      planP2: 'P2 — 14 jours',
      planP3: 'P3 — 30 jours',
      chooseAmount: 'Choisissez le montant de votre investissement',
      selectedAmount: 'Montant sélectionné',
      addInvestment: 'Investir maintenant',
      tierDetails: 'Détails de la formule',
      duration7: 'Durée : 7 jours',
      duration14: 'Durée : 14 jours',
      duration30: 'Durée : 30 jours',
      simulationNotice: "ribar granti",
      principalTitle: 'Retirer mon capital et mes bénéfices',
      principalInfo: 'Cette demande concerne uniquement les investissements P1, P2 et P3 arrivés à maturité.',
      unclaimedInfo: 'Le capital et les bénéfices disponibles non réclamés seront regroupés dans une seule demande.',
      requestPrincipal: 'Demander le retrait du capital',
      weeklyAvailable: 'Bénéfices hebdomadaires disponibles',
      weeklyCalculated: 'Calculés après chaque période complète de 7 jours.',
      requestProfit: 'Demander le retrait des bénéfices',
      profitHistory: 'Historique des bénéfices hebdomadaires',
      noProfitHistory: 'Aucun bénéfice enregistré pour le moment.',
      week: 'Semaine',
      status: 'Statut',
      availableStatus: 'Disponible',
      waitingStatus: 'En attente',
      paidSimulation: 'Payé (simulation)',
      estimatedWeeklyProfit: 'Profit estimé par semaine',
      estimatedTotalProfit: 'Profit estimé sur toute la durée',
      estimatedFinalAmount: 'Capital + profit estimé',
      ratesLoading: 'Chargement des taux...',
      weeklyProfitSettings: 'Paramètres des profits hebdomadaires',
      profitP1: 'Profit hebdomadaire P1 (2 000 à 100 000 FCFA) - %',
      profitP2: 'Profit hebdomadaire P2 (100 001 à 500 000 FCFA) - %',
      profitP3: 'Profit hebdomadaire P3 (500 001 à 1 000 000 FCFA) - %',
    },
    ha: {
      dashboard: 'Babban shafi',
      welcome: 'Barka da zuwa',
      phone: 'Lambar waya',
      password: 'Kalmar sirri',
      login: 'Shiga',
      capital: 'Jimillar jari',
      invested: 'Adadin jarin da aka saka',
      profit: 'Ribar kwaikwayo',
      add: 'Saka jari',
      amount: 'Shigar da adadi',
      minimum: 'Mafi ƙaranci: 2 000 FCFA',
      submit: 'Ajiye',
      history: 'Tarihin jarin da aka saka',
      empty: 'Ba a saka jari ba tukuna',
      logout: 'Fita',
      admin: 'Shafin mai gudanarwa',
      adminLogin: 'Shigar mai gudanarwa',
      adminPassword: 'Kalmar sirrin mai gudanarwa',
      users: 'Masu amfani',
      totalInvestments: 'Yawan jarin da aka saka',
      totalCapital: 'Jimillar jarin gwaji',
      userList: 'Jerin masu amfani',
      viewHistory: 'Duba tarihi',
      back: 'Komawa',
      adminLogout: 'Fita daga shafin gudanarwa',
      noUsers: 'Babu masu amfani',
      searchUsers: 'Nema da suna ko lambar waya',
      noResults: 'Ba a sami mai amfani ba',
      count: 'Yawan jarin da aka saka',
      withdrawal: 'Buƙatar cire kuɗi',
      withdrawAmount: 'Adadin kuɗin da ake buƙata',
      method: 'Hanyar karɓar kuɗi',
      nita: 'NITA',
      amana: 'AMANA',
      accountNumber: 'Lambar asusu ko waya',
      requestWithdrawal: 'Aika buƙata',
      withdrawalHistory: 'Tarihin cire kuɗi',
      pending: 'Ana jira',
      approved: 'An amince',
      rejected: 'An ƙi',
      noWithdrawals: 'Babu buƙatar cire kuɗi',
      adminWithdrawals: 'Buƙatun cire kuɗi',
      approve: 'Amince',
      reject: 'Ƙi',
      noRequests: 'Babu buƙatu',
      deposit: 'Saka kuɗi',
      investTitle: 'Zuba jari',
      oldInvestment: "Tsohon jari",
      historyFormula: "Tsarin jari",
      historyDuration: "Tsawon lokaci",
      historyRate: "Adadin ribar mako-mako",
      historyMaturity: "Ranar cika wa",
      historyDate: "Ranar saka jari",
      withdrawTitle: 'Cire kuɗi',
      searchTitle: 'Nema',
      communityTitle: "Al'umma",
      profileTitle: 'Bayanan asusu',
      settingsTitle: 'Saituna',
      language: 'Harshe',
      home: 'Gida',
      historyNav: 'Tarihi',
      profileNav: 'Asusu',
      settingsNav: 'Saituna',
      appUpdateTitle: 'Sabon sigar manhaja',
      appUpdateDescription: 'Sauke sabon sigar manhajar Android.',
      downloadApk: 'Sauke sabon APK',
      depositIntro: 'Ƙara kuɗi a asusunka.',
      depositAmount: 'Adadin kuɗin da za a saka',
      choosePayment: 'Zaɓi hanyar biyan kuɗi',
      chooseReceipt: 'Zaɓi shaidar biyan kuɗi',
      continue: 'Ci gaba',
      searchPlaceholder: 'Nemi adadi ko lambar asusu...',
      investmentExample: 'Misalin lissafin zuba jari',
      demoWarning: 'Gwaji ne kawai. Ba a yin biyan kuɗi na gaske.',
      totalBalance: 'Jimillar kuɗin asusunka',
      dashboardSubtitle: 'Babban shafin asusunka',
      accountActions: 'Ayyukan asusunka',
      paymentChosen: 'Hanyar biyan kuɗin da aka zaɓa',
      amountEntered: 'Adadin da aka shigar',
      example: 'Misali',
      principal: 'Asalin jarin da aka saka',
      example20: 'Misalin kashi 20%',
      exampleTotal: 'Jimillar kwaikwayo',
      testCalculation: 'Wannan lissafi na gwaji ne kawai. Ba a tabbatar da samun riba ba.',
      withdrawEligibility: 'Cancantar cire kuɗi',
      withdrawMinimum: 'Mafi ƙarancin cire kuɗi: 1 000 FCFA',
      waitingTime: 'Lokacin jira:',
      days: 'kwanaki',
      eligibleDate: 'Ranar da za a cancanci cire kuɗi:',
      waitingComplete: 'Lokacin jira ya cika.',
      waitingIncomplete: 'Lokacin jira bai cika ba tukuna.',
      noInvestmentData: 'Babu bayanan zuba jari.',
      foundInvestments: 'An gano jarin da aka saka',
      withdrawalRequests: 'Buƙatun cire kuɗi',
      receiverNumber: 'Lambar karɓar kuɗi:',
      paymentMethodLabel: 'Hanyar karɓar kuɗi:',
      statusLabelText: 'Matsayi:',
      waitingAdmin: 'Buƙatarka tana jiran tantancewar mai gudanarwa.',
      withdrawApproved: 'An amince da buƙatarka. Ana jiran aika kuɗi.',
      withdrawPaid: 'An aika kuɗin. Duba asusunka.',
      withdrawRejected: 'An ƙi buƙatarka. Tuntuɓi mai gudanarwa.',
      unknownStatus: 'Matsayin buƙatar bai bayyana ba.',
      communityIntro: "Kasance cikin al'ummar APP INVESTISSEMENT.",
      whatsappInfo: 'Za a saka hanyar shiga ƙungiyar WhatsApp bayan kammala manhajar.',
      telegramInfo: 'Bi Channel ɗinmu na hukuma domin samun sanarwa da sabbin bayanai.',
      telegramJoin: 'Shiga Channel na Telegram',
      comingSoon: 'Za a samu nan ba da jimawa ba',
      adminSettingsTitle: 'Saitunan APP INVESTISSEMENT',
      investmentLimits: 'Iyakar adadin zuba jari',
      minInvestmentLabel: 'Mafi ƙarancin jari (FCFA)',
      maxInvestmentLabel: 'Mafi yawan jari (FCFA)',
      profitSettings: 'Saitunan ribar jari',
      profitRateLabel: 'Adadin riba (%)',
      profitPeriodLabel: 'Lokacin lissafin riba',
      monthly: 'Kowane wata',
      quarterly: 'Kowane watanni uku',
      annually: 'Kowace shekara',
      enableNita: 'Kunna biyan kuɗi ta NITA',
      nitaDetails: 'Bayanan NITA',
      nitaAccountName: 'Sunan mai asusun NITA',
      nitaAccountNumber: 'Lambar asusun NITA',
      enableAmana: 'Kunna biyan kuɗi ta AMANA',
      amanaDetails: 'Bayanan AMANA',
      amanaAccountName: 'Sunan mai asusun AMANA',
      amanaAccountNumber: 'Lambar asusun AMANA',
      saveSettings: 'Ajiye saituna',
      adminHome: 'Gida',
      adminUsers: 'Masu amfani',
      adminDeposits: 'Buƙatun saka kuɗi',
      adminInvestments: 'Zuba jari',
      adminReports: 'Rahotanni',
      depositRequests: 'Buƙatun saka kuɗi',
      noDepositRequests: 'Babu buƙatar saka kuɗi a yanzu.',
      phoneLabel: 'Lambar waya',
      amountLabel: 'Adadi',
      paymentMethod: 'Hanyar biyan kuɗi',
      requestDate: 'Ranar buƙata',
      receiptLabel: 'Shaidar biyan kuɗi',
      receiptUploaded: 'An loda shaidar biyan kuɗi',
      noReceipt: 'Babu shaida',
      viewReceipt: 'Duba shaida',
      approveAction: 'Amince',
      rejectAction: 'Ƙi',
      markPaid: 'An biya kuɗin',
      adminSettings: 'Saituna',
      register: 'Rajista',
      createAccount: 'Ƙirƙiri sabon asusu',
      fullName: 'Cikakken suna',
      referralCode: 'Lambar gayyata (ba dole ba)',
      backToLogin: 'Komawa shafin shiga',
      yourReferralCode: 'Lambar gayyatarka',
      fileChosen: 'Fayil ɗin da aka zaɓa',
      choosePlan: 'Zaɓi tsarin jarin da kake so:',
      planP1: 'P1 — Kwanaki 7',
      planP2: 'P2 — Kwanaki 14',
      planP3: 'P3 — Kwanaki 30',
      chooseAmount: 'Zaɓi adadin jarinka',
      selectedAmount: 'Adadin da ka zaɓa',
      addInvestment: 'Saka jari yanzu',
      tierDetails: 'Bayani kan tsarin',
      duration7: 'Tsawon lokaci: kwanaki 7',
      duration14: 'Tsawon lokaci: kwanaki 14',
      duration30: 'Tsawon lokaci: kwanaki 30',
      simulationNotice: "ribar granti",
      principalTitle: 'Cire jarina da ribata',
      principalInfo: 'Wannan buƙata ta shafi jarin P1, P2 da P3 ne kawai da suka kai lokacin cikawa.',
      unclaimedInfo: 'Za a haɗa jarin da ribar da ba a cire ba cikin buƙata guda.',
      requestPrincipal: 'Nemi cire jarin',
      weeklyAvailable: 'Ribar mako-mako da ake da ita',
      weeklyCalculated: 'Ana lissafa ta bayan kammala kowane kwanaki 7.',
      requestProfit: 'Nemi cire ribar',
      profitHistory: 'Tarihin ribar mako-mako',
      noProfitHistory: 'Ba a samu ribar da aka rubuta ba tukuna.',
      week: 'Mako',
      status: 'Matsayi',
      availableStatus: 'Akwai',
      waitingStatus: 'Ana jira',
      paidSimulation: 'An biya (kwaikwayo)',
      estimatedWeeklyProfit: 'Ribar da ake tsammani a kowane sati',
      estimatedTotalProfit: 'Jimillar ribar da ake tsammani',
      estimatedFinalAmount: 'Jari da ribar da ake tsammani',
      ratesLoading: 'Ana loda kaso...',
      weeklyProfitSettings: 'Saitunan ribar mako-mako',
      profitP1: 'Ribar mako-mako P1 (2,000 zuwa 100,000 FCFA) - %',
      profitP2: 'Ribar mako-mako P2 (100,001 zuwa 500,000 FCFA) - %',
      profitP3: 'Ribar mako-mako P3 (500,001 zuwa 1,000,000 FCFA) - %',
    },
    ar: {
      dashboard: "لوحة التحكم",
      welcome: "مرحبا بك",
      phone: "رقم الهاتف",
      password: "كلمة المرور",
      login: "تسجيل الدخول",
      capital: "إجمالي رأس المال",
      invested: "المبلغ المستثمر",
      profit: "الربح التجريبي",
      add: "استثمر",
      amount: "أدخل المبلغ",
      minimum: "الحد الأدنى: 2000 فرنك",
      submit: "حفظ الاستثمار",
      history: "سجل الاستثمارات",
      empty: "لا توجد استثمارات بعد",
      logout: "تسجيل الخروج",
      notice: "بيانات تجريبية فقط",
      admin: "لوحة الإدارة",
      adminLogin: "دخول المسؤول",
      adminPassword: "كلمة مرور المسؤول",
      users: "المستخدمون",
      totalInvestments: "عدد الاستثمارات",
      totalCapital: "إجمالي رأس المال التجريبي",
      userList: "قائمة المستخدمين",
      viewHistory: "عرض السجل",
      back: "رجوع",
      adminLogout: "خروج المسؤول",
      noUsers: "لا يوجد مستخدمون",
      searchUsers: "ابحث بالاسم أو رقم الهاتف",
      noResults: "لم يتم العثور على مستخدم",
      count: "عدد الاستثمارات",
      withdrawal: "طلب سحب الأموال",
      withdrawAmount: "المبلغ المطلوب",
      method: "طريقة الاستلام",
      nita: "محفظة الهاتف",
      amana: "بنك",
      accountNumber: "رقم الحساب أو الهاتف",
      requestWithdrawal: "إرسال طلب السحب",
      withdrawalHistory: "سجل طلبات السحب",
      pending: "قيد الانتظار",
      approved: "تمت الموافقة",
      rejected: "مرفوض",
      noWithdrawals: "لا توجد طلبات سحب",
      adminWithdrawals: "طلبات السحب",
      approve: "موافقة",
      reject: "رفض",
      noRequests: "لا توجد طلبات",
      deposit: "إيداع الأموال",
      investTitle: "استثمار",
      oldInvestment: "استثمار سابق",
      historyFormula: "خطة الاستثمار",
      historyDuration: "المدة",
      historyRate: "نسبة الربح الأسبوعي",
      historyMaturity: "تاريخ الاستحقاق",
      historyDate: "تاريخ الاستثمار",
      withdrawTitle: "سحب الأموال",
      searchTitle: "بحث",
      communityTitle: "المجتمع",
      profileTitle: "الملف الشخصي",
      settingsTitle: "الإعدادات",
      language: "اللغة",
      home: "الرئيسية",
      historyNav: "السجل",
      profileNav: "الملف الشخصي",
      settingsNav: "الإعدادات",
      appUpdateTitle: "إصدار جديد",
      appUpdateDescription: "تحميل أحدث نسخة من تطبيق Android.",
      downloadApk: "تحميل APK الجديد",
      depositIntro: "أضف الأموال إلى حسابك.",
      depositAmount: "المبلغ المراد إيداعه",
      choosePayment: "اختر طريقة الدفع",
      chooseReceipt: "اختر إيصال الدفع",
      continue: "متابعة",
      searchPlaceholder: "ابحث عن مبلغ أو رقم حساب...",
      investmentExample: "مثال على حساب الاستثمار",
      demoWarning: "نسخة تجريبية فقط. لا توجد تحويلات حقيقية.",
      totalBalance: "إجمالي رصيد حسابك",
      dashboardSubtitle: "لوحة التحكم الخاصة بحسابك",
      accountActions: "أنشطة حسابك",
      paymentChosen: "طريقة الدفع المختارة",
      amountEntered: "المبلغ الذي أدخلته",
      example: "مثال",
      principal: "رأس المال المستثمر",
      example20: "مثال بنسبة 20٪",
      exampleTotal: "الإجمالي الافتراضي",
      testCalculation: "هذا الحساب تجريبي فقط. لا يوجد ربح مضمون.",
      withdrawEligibility: "أهلية السحب",
      withdrawMinimum: "الحد الأدنى للسحب: 1,000 فرنك",
      waitingTime: "مدة الانتظار:",
      days: "أيام",
      eligibleDate: "تاريخ الأهلية:",
      waitingComplete: "انتهت مدة الانتظار.",
      waitingIncomplete: "لم تنتهِ مدة الانتظار بعد.",
      noInvestmentData: "لا توجد بيانات استثمار.",
      foundInvestments: "الاستثمارات التي تم العثور عليها",
      withdrawalRequests: "طلبات السحب",
      receiverNumber: "رقم استلام الأموال:",
      paymentMethodLabel: "طريقة استلام الأموال:",
      statusLabelText: "الحالة:",
      waitingAdmin: "طلبك قيد مراجعة المسؤول.",
      withdrawApproved: "تمت الموافقة على طلبك. في انتظار تحويل الأموال.",
      withdrawPaid: "تم إرسال الأموال. تحقق من حسابك.",
      withdrawRejected: "تم رفض طلبك. تواصل مع المسؤول لمعرفة السبب.",
      unknownStatus: "حالة الطلب غير معروفة.",
      communityIntro: "انضم إلى مجتمع APP INVESTISSEMENT.",
      whatsappInfo: "ستتم إضافة رابط مجموعة واتساب بعد الانتهاء من التطبيق.",
      telegramInfo: "تابع قناتنا الرسمية لاستلام الإعلانات وآخر أخبار التطبيق.",
      telegramJoin: "انضم إلى قناة تيليجرام",
      comingSoon: "الرابط متاح قريباً",
      adminSettingsTitle: "إعدادات APP INVESTISSEMENT",
      investmentLimits: "حدود الاستثمار",
      minInvestmentLabel: "الحد الأدنى للاستثمار (FCFA)",
      maxInvestmentLabel: "الحد الأقصى للاستثمار (FCFA)",
      profitSettings: "إعدادات العائد",
      profitRateLabel: "نسبة العائد (%)",
      profitPeriodLabel: "فترة حساب العائد",
      monthly: "كل شهر",
      quarterly: "كل ثلاثة أشهر",
      annually: "كل سنة",
      enableNita: "تفعيل الدفع عبر NITA",
      nitaDetails: "بيانات NITA",
      nitaAccountName: "اسم صاحب حساب NITA",
      nitaAccountNumber: "رقم حساب NITA",
      enableAmana: "تفعيل الدفع عبر AMANA",
      amanaDetails: "بيانات AMANA",
      amanaAccountName: "اسم صاحب حساب AMANA",
      amanaAccountNumber: "رقم حساب AMANA",
      saveSettings: "حفظ الإعدادات",
      adminHome: "الرئيسية",
      adminUsers: "المستخدمون",
      adminDeposits: "طلبات الإيداع",
      adminWithdrawals: "طلبات السحب",
      adminInvestments: "الاستثمارات",
      adminReports: "التقارير",
      depositRequests: "طلبات الإيداع",
      noDepositRequests: "لا توجد طلبات إيداع حالياً.",
      phoneLabel: "رقم الهاتف",
      amountLabel: "المبلغ",
      paymentMethod: "طريقة الدفع",
      requestDate: "تاريخ الطلب",
      receiptLabel: "الإيصال",
      receiptUploaded: "تم رفع الإيصال",
      noReceipt: "لا يوجد إيصال",
      viewReceipt: "عرض الإيصال",
      approveAction: "موافقة",
      rejectAction: "رفض",
      markPaid: "تم إرسال المبلغ",
      adminSettings: "الإعدادات",
      register: "إنشاء حساب",
      createAccount: "إنشاء حساب جديد",
      fullName: "الاسم الكامل",
      referralCode: "رمز الدعوة (اختياري)",
      backToLogin: "العودة إلى تسجيل الدخول",
      yourReferralCode: "رمز دعوتك",
      fileChosen: 'الملف المحدد',
      choosePlan: 'اختر خطة الاستثمار التي تريدها:',
      planP1: 'P1 — 7 أيام',
      planP2: 'P2 — 14 يومًا',
      planP3: 'P3 — 30 يومًا',
      chooseAmount: 'اختر مبلغ استثمارك',
      selectedAmount: 'المبلغ المحدد',
      addInvestment: 'استثمر الآن',
      tierDetails: 'تفاصيل الخطة',
      duration7: 'المدة: 7 أيام',
      duration14: 'المدة: 14 يومًا',
      duration30: 'المدة: 30 يومًا',
      simulationNotice: "ribar granti",
      principalTitle: 'سحب رأس المال والأرباح',
      principalInfo: 'يخص هذا الطلب استثمارات P1 وP2 وP3 التي وصلت إلى تاريخ الاستحقاق فقط.',
      unclaimedInfo: 'سيتم جمع رأس المال والأرباح المتاحة غير المسحوبة في طلب واحد.',
      requestPrincipal: 'طلب سحب رأس المال',
      weeklyAvailable: 'الأرباح الأسبوعية المتاحة',
      weeklyCalculated: 'يتم احتسابها بعد كل فترة كاملة مدتها 7 أيام.',
      requestProfit: 'طلب سحب الأرباح',
      profitHistory: 'سجل الأرباح الأسبوعية',
      noProfitHistory: 'لا توجد أرباح مسجلة حتى الآن.',
      week: 'الأسبوع',
      status: 'الحالة',
      availableStatus: 'متاح',
      waitingStatus: 'قيد الانتظار',
      paidSimulation: 'مدفوع (محاكاة)',
      estimatedWeeklyProfit: 'الربح المتوقع أسبوعياً',
      estimatedTotalProfit: 'إجمالي الربح المتوقع طوال المدة',
      estimatedFinalAmount: 'رأس المال + الربح المتوقع',
      ratesLoading: 'جارٍ تحميل النسب...',
      weeklyProfitSettings: 'إعدادات الأرباح الأسبوعية',
      profitP1: 'ربح P1 الأسبوعي (2,000 إلى 100,000 FCFA) - %',
      profitP2: 'ربح P2 الأسبوعي (100,001 إلى 500,000 FCFA) - %',
      profitP3: 'ربح P3 الأسبوعي (500,001 إلى 1,000,000 FCFA) - %',
    },
  };

  const t = words[language] || words.fr;

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/investment-rates`)
      .then((response) => {
        if (!response.ok) throw new Error("Unable to load rates");
        return response.json();
      })
      .then((data) => {
        if (!cancelled) setInvestmentRates(data.rates || {});
      })
      .catch((error) => console.error("Investment rates error:", error));
    return () => { cancelled = true; };
  }, []);

  const selectedDurationDays =
    selectedTier === "P1" ? 7 : selectedTier === "P2" ? 14 : 30;

  const selectedWeeklyRate = investmentRates
    ? Number(investmentRates[`p${selectedTier.slice(1)}_profit_rate`] || 0)
    : null;

  const estimatedWeeklyProfit =
    amount && selectedWeeklyRate !== null
      ? Math.round(Number(amount) * selectedWeeklyRate / 100)
      : 0;

  const estimatedCompletedWeeks = Math.floor(selectedDurationDays / 7);
  const estimatedTotalProfit = estimatedWeeklyProfit * estimatedCompletedWeeks;

  useEffect(() => {
    localStorage.setItem("invest_language", language);

    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  }, [language]);


  const filteredAdminUsers = adminUsers.filter((item) => {
    const search = userSearch.trim().toLowerCase();

    return (
      String(item.fullname || "").toLowerCase().includes(search) ||
      String(item.phone || "").toLowerCase().includes(search)
    );
  });

  const total = investments.reduce(
    (sum, item) => sum + Number(item.amount),
    0
  );

  function getReferralLink() {
    const code = user?.referralCode;
    if (!code) return "";
    return `${window.location.origin}/?ref=${encodeURIComponent(code)}`;
  }

  async function copyReferralLink() {
    const link = getReferralLink();
    if (!link) {
      setMessage("Code de parrainage introuvable. Veuillez vous reconnecter.");
      return;
    }

    try {
      await navigator.clipboard.writeText(link);
      setMessage("Lien de parrainage copié avec succès !");
    } catch {
      setMessage("Impossible de copier le lien. Veuillez réessayer.");
    }
  }

  async function shareReferral() {
    const link = getReferralLink();

    if (!link) {
      setMessage("Code de parrainage introuvable. Veuillez vous reconnecter.");
      return;
    }

    const message = `${t.inviteMessage || "Inscrivez-vous avec ce lien :"} ${link}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: "APP INVESTISSEMENT",
          text: message,
          url: link
        });
      } catch (error) {
        if (error.name !== "AbortError") {
          setMessage("Impossible de partager le lien.");
        }
      }
    } else {
      await copyReferralLink();
    }
  }

  async function login(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, password }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Échec de la connexion.");
      }

      if (!result.token) throw new Error("Jeton de sécurité introuvable.");
      setUser(result.user);
      localStorage.setItem("invest_user", JSON.stringify(result.user));
      localStorage.setItem("invest_token", result.token);
      setPassword("");
      setMessage(
        language === "fr"
          ? "Connexion réussie !"
          : language === "ar"
            ? "تم تسجيل الدخول بنجاح!"
            : "An shiga cikin nasara!"
      );
    } catch (error) {
      setMessage(error.message || "Erreur de connexion au serveur.");
    } finally {
      setLoading(false);
    }
  }

  async function register(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullname,
          phone: registerPhone,
          password: registerPassword,
          language,
          referralCode
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "An kasa bude asusu");
      }

      setPhone(registerPhone);
      setPassword("");
      setFullname("");
      setRegisterPhone("");
      setRegisterPassword("");
      setReferralCode("");
      setShowRegister(false);

      setMessage(
        `${result.message} ${t.yourReferralCode}: ${result.referralCode || ""}`
      );
      sessionStorage.setItem("registration_success", "yes");
      window.history.pushState(
        { registrationSuccess: true },
        "",
        "/inscription-reussie"
      );
      setRegistrationSuccess(true);
    } catch (error) {
      setMessage(error.message || "Erreur de connexion au serveur.");
    } finally {
      setLoading(false);
    }
  }

  async function loadReferralCount() {
    const token = localStorage.getItem("invest_token");
    if (!token) {
      setReferralCount(0);
      return;
    }

    try {
      const response = await fetch(`${API}/referrals`, {
        headers: { Authorization: token }
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Impossible de charger les invitations.");
      }

      setReferralCount(Number(result.total || 0));
    } catch (error) {
      console.error("REFERRAL COUNT:", error);
    }
  }

  async function loadInvestments(userId) {
    try {
      const response = await fetch(`${API}/investments/${userId}`, { headers: { Authorization: localStorage.getItem("invest_token") || "" } });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Ba a iya karanta jari ba");
      }

      setInvestments(result.investments || []);
      setAvailableProfit(Number(result.availableProfit || 0));
      setProfitHistory(result.profitHistory || []);
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function loadWithdrawals(userId) {
    try {
      const response = await fetch(`${API}/withdrawals/${userId}`, { headers: { Authorization: localStorage.getItem("invest_token") || "" } });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Impossible de charger les demandes.");
      }

      setWithdrawals(result.withdrawals || []);
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function loadWithdrawalEligibility(userId) {
    try {
      const response = await fetch(`${API}/withdrawal-eligibility/${userId}`, { headers: { Authorization: localStorage.getItem("invest_token") || "" } });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Impossible de charger les conditions de retrait.");
      setWithdrawalEligibility(result);
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function loadWallet() {
    const token = localStorage.getItem("invest_token");

    if (!token) {
      setWallet(null);
      return;
    }

    try {
      const response = await fetch(`${API}/wallet`, {
        headers: { Authorization: token }
      });
      const result = await response.json();

      if (response.status === 401) {
        localStorage.removeItem("invest_user");
        localStorage.removeItem("invest_token");
        setUser(null);
        setWallet(null);
        setMessage("Da fatan sake shiga asusunka.");
        return;
      }

      if (!response.ok) {
        throw new Error(result.message || "Ba a iya karanta Wallet ba");
      }

      setWallet(result);
    } catch (error) {
      setMessage(error.message || "Matsalar karanta Wallet.");
    }
  }

  useEffect(() => {
    if (user?.id) {
      loadInvestments(user.id);
      loadWithdrawals(user.id);
      loadWithdrawalEligibility(user.id);
      loadWallet();
      loadReferralCount();
    } else {
      setWithdrawalEligibility(null);
      setWallet(null);
      setReferralCount(0);
    }
  }, [user]);

  async function requestDeposit(e) {
    e.preventDefault();

    const value = Number(depositAmount);
    const token = localStorage.getItem("invest_token");

    if (!token) {
      setMessage("Da fatan sake shiga asusunka.");
      return;
    }

    if (!Number.isSafeInteger(value) || value < 1000 || value > 1000000) {
      setMessage("Dole kuɗin dépôt ya kasance daga 1,000 zuwa 1,000,000 FCFA.");
      return;
    }

    if (!depositReceipt) {
      setMessage(
        language === "fr"
          ? "Veuillez sélectionner un reçu avant d'envoyer la demande de dépôt."
          : language === "ar"
            ? "يرجى اختيار إيصال قبل إرسال طلب الإيداع."
            : "Da fatan zaɓi hoton reçu kafin aika buƙatar dépôt."
      );
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/deposits`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: token,
        },
        body: JSON.stringify({
          amount: value,
          method: depositMethod,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "An samu matsala wajen aika dépôt.");
      }

      const formData = new FormData();
      formData.append("receipt", depositReceipt);

      const uploadResponse = await fetch(
        `${API}/deposits/${result.depositId}/receipt`,
        {
          method: "POST",
          headers: {
            Authorization: token,
          },
          body: formData,
        }
      );

      const uploadResult = await uploadResponse.json();

      if (!uploadResponse.ok) {
        throw new Error(uploadResult.message || "Impossible d’envoyer le reçu.");
      }

      setMessage(
        language === "fr"
          ? `Votre demande de dépôt avec le reçu a été envoyée. Numéro de demande : ${result.depositId}. En attente de vérification par l’administrateur.`
          : language === "ar"
            ? `تم إرسال طلب الإيداع مع الإيصال. رقم الطلب: ${result.depositId}. في انتظار مراجعة المسؤول.`
            : `An aika buƙatar dépôt da reçu. Lambar buƙata: ${result.depositId}. Ana jiran Admin ya duba.`
      );

      setDepositReceipt(null);
      setDepositStep(1);
    } catch (error) {
      setMessage(error.message || "Erreur de connexion au serveur.");
    } finally {
      setLoading(false);
    }
  }

  async function addInvestment(e) {
    if (e?.preventDefault) e.preventDefault();

    const value = Number(amount);
    const allowedAmounts = [
      2000, 5000, 10000, 20000, 50000, 70000, 80000, 100000,
      100001, 150000, 200000, 250000, 300000, 350000, 400000, 500000,
      500001, 600000, 700000, 750000, 800000, 850000, 900000, 1000000
    ];

    if (!Number.isSafeInteger(value) || !allowedAmounts.includes(value)) {
      setMessage("Zaɓi ɗaya daga cikin adadin jarin da aka nuna.");
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const token = localStorage.getItem("invest_token");

      if (!token) {
        throw new Error("Da fatan sake shiga asusunka.");
      }

      const response = await fetch(`${API}/investments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: token,
        },
        body: JSON.stringify({ amount: value }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Une erreur est survenue.");
      }

      setAmount("");
      setMessage(
        language === "fr"
          ? "Votre investissement de démonstration a été enregistré avec succès."
          : language === "ar"
            ? "تم تسجيل استثمارك التجريبي بنجاح."
            : "Votre investissement de démonstration a été enregistré avec succès."
      );
      await loadInvestments(user.id);
      await loadWithdrawalEligibility(user.id);
      await loadWallet();
    } catch (error) {
      setMessage(error.message || "Erreur de connexion au serveur.");
    } finally {
      setLoading(false);
    }
  }

  async function requestProfitWithdrawal() {
    if (accountNumber.trim().length < 5) {
      setMessage("Veuillez saisir un numéro NITA ou AMANA valide.");
      return;
    }
    if (Number(availableProfit) <= 0) {
      setMessage("Aucun bénéfice hebdomadaire disponible.");
      return;
    }
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch(`${API}/profit-withdrawals`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: localStorage.getItem("invest_token") || "" },
        body: JSON.stringify({
          userId: user.id,
          method: withdrawMethod,
          accountNumber: accountNumber.trim()
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Échec de la demande.");
      setMessage(result.message || "Demande envoyée.");
      await loadInvestments(user.id);
      await loadWithdrawals(user.id);
    } catch (error) {
      setMessage(error.message || "Erreur de connexion.");
    } finally {
      setLoading(false);
    }
  }

  async function requestPrincipalWithdrawal() {
    if (accountNumber.trim().length < 5) {
      setMessage("Veuillez saisir un numéro NITA ou AMANA valide.");
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/principal-withdrawals`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: localStorage.getItem("invest_token") || "" },
        body: JSON.stringify({
          userId: user.id,
          method: withdrawMethod,
          accountNumber: accountNumber.trim()
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Échec de la demande.");
      }

      setMessage(result.message || "Demande de retrait envoyée.");
      await loadInvestments(user.id);
      await loadWithdrawals(user.id);
    } catch (error) {
      setMessage(error.message || "Erreur de connexion.");
    } finally {
      setLoading(false);
    }
  }

  async function requestWithdrawal(e) {
    e.preventDefault();

    const value = Number(withdrawAmount);

    if (!Number.isSafeInteger(value) || value < 1000) {
      setMessage(language === "fr" ? "Le retrait minimum est de 1 000 FCFA." :
        language === "ar" ? "الحد الأدنى للسحب هو 1000 فرنك." :
        "Le retrait minimum est de 1 000 FCFA.");
      return;
    }

    if (accountNumber.trim().length < 5) {
      setMessage("Veuillez saisir un numéro de téléphone ou de compte valide.");
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/withdrawals`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: localStorage.getItem("invest_token") || "" },
        body: JSON.stringify({
          userId: user.id,
          amount: value,
          method: withdrawMethod,
          accountNumber: accountNumber.trim(),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Échec de la demande de retrait.");
      }

      setWithdrawAmount("");
      setAccountNumber("");
      setMessage(result.message || "Votre demande de retrait a été envoyée.");
      await loadWithdrawals(user.id);
    } catch (error) {
      setMessage(error.message || "Erreur de connexion au serveur.");
    } finally {
      setLoading(false);
    }
  }

  function statusLabel(status) {
    if (status === "approved") return t.approved;
    if (status === "rejected") return t.rejected;
    return t.pending;
  }

  async function logout() {
    const token = localStorage.getItem("invest_token");

    try {
      if (token) {
        await fetch(`${API}/logout`, {
          method: "POST",
          headers: {
            Authorization: token
          }
        });
      }
    } catch (error) {
      console.error("Erreur lors de la déconnexion:", error);
    } finally {
      localStorage.removeItem("invest_user");
      localStorage.removeItem("invest_token");
      setUser(null);
      setInvestments([]);
      setWithdrawals([]);
      setPassword("");
      setMessage("");
    }
  }

  async function adminLogin(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: adminPassword }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Échec de la connexion administrateur.");
      }

      setAdminToken(result.token);
      setAdminPassword("");
      await loadAdminData(result.token);
      setMessage(result.message || "Connexion administrateur réussie !");
    } catch (error) {
      setMessage(error.message || "Erreur de connexion à l’espace administrateur.");
    } finally {
      setLoading(false);
    }
  }

  async function viewDepositReceipt(id) {
    try {
      setMessage("Ana buɗe rasit...");

      const response = await fetch(
        `${API}/admin/deposits/${id}/receipt`,
        {
          headers: { Authorization: adminToken },
        }
      );

      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.message || "Impossible d’ouvrir le reçu.");
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const newWindow = window.open("", "_blank");

      if (!newWindow) {
        URL.revokeObjectURL(url);
        throw new Error("La nouvelle fenêtre a été bloquée. Veuillez autoriser les fenêtres contextuelles.");
      }

      newWindow.location.href = url;
      setMessage("Reçu ouvert.");
    } catch (error) {
      setMessage(error.message || "Erreur lors de l’ouverture du reçu.");
    }
  }

  async function loadAdminData(token) {
    const headers = { Authorization: token };

    const [
      overviewResponse,
      usersResponse,
      withdrawalsResponse,
      depositsResponse,
      settingsResponse,
    ] = await Promise.all([
      fetch(`${API}/admin/overview`, { headers }),
      fetch(`${API}/admin/users`, { headers }),
      fetch(`${API}/admin/withdrawals`, { headers }),
      fetch(`${API}/admin/deposits`, { headers }),
      fetch(`${API}/admin/settings`, { headers }),
    ]);

    const overview = await overviewResponse.json();
    const users = await usersResponse.json();
    const withdrawalData = await withdrawalsResponse.json();
    const depositData = await depositsResponse.json();
    const settingsData = await settingsResponse.json();

    if (!overviewResponse.ok) {
      throw new Error(overview.message || "Ba a iya karanta bayanan Admin ba");
    }

    if (!usersResponse.ok) {
      throw new Error(users.message || "Ba a iya karanta masu amfani ba");
    }

    if (!withdrawalsResponse.ok) {
      throw new Error(withdrawalData.message || "Impossible de charger les demandes de retrait.");
    }

    if (!settingsResponse.ok) {
      throw new Error(settingsData.message || "Impossible de charger les paramètres.");
    }

    setAdminSettings((previous) => ({
      ...previous,
      ...settingsData.settings,
    }));

    setAdminOverview(overview);
    setAdminUsers(users.users || []);
    setAdminWithdrawals(withdrawalData.withdrawals || []);
    setAdminDeposits(depositData.deposits || []);
  }

  async function saveAdminSettings(e) {
  e.preventDefault();
  setLoading(true);
  setMessage("");

  try {
    const response = await fetch(`${API}/admin/settings`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: adminToken,
      },
      body: JSON.stringify({ settings: adminSettings }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "An kasa ajiye saituna");
    }

    setMessage("An ajiye saitunan cikin nasara!");
  } catch (error) {
    setMessage(error.message);
  } finally {
    setLoading(false);
  }
}
  async function reviewDeposit(id, status) {
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/admin/deposits/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: adminToken,
        },
        body: JSON.stringify({ status }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Ba a iya sabunta dépôt ba");
      }

      setMessage(result.message);
      await loadAdminData(adminToken);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function reviewWithdrawal(id, status) {
    let payment_reference = "";

    if (status === "paid") {
      const confirmed = window.confirm(
        "Confirmez-vous que le paiement a été envoyé au numéro indiqué ?"
      );

      if (!confirmed) return;

      payment_reference = window.prompt(
        "Shigar da lambar shaidar ciniki (Payment Reference):"
      );

      if (!payment_reference || !payment_reference.trim()) {
        setMessage("Dole ne ka shigar da payment reference.");
        return;
      }
    }

    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/admin/withdrawals/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: adminToken,
        },
        body: JSON.stringify({
          status,
          payment_reference: payment_reference.trim(),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Ba a iya sabunta bukatar ba");
      }

      setMessage(result.message);
      await loadAdminData(adminToken);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function viewUserHistory(selected) {
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(
        `${API}/admin/users/${selected.id}/investments`,
        {
          headers: { Authorization: adminToken },
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Ba a iya karanta tarihin ba");
      }

      setSelectedUser(selected);
      setSelectedHistory(result.investments || []);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function adminLogout() {
    const token = adminToken;

    try {
      if (token) {
        await fetch(`${API}/admin/logout`, {
          method: "POST",
          headers: {
            Authorization: token
          }
        });
      }
    } catch (error) {
      console.error("Erreur lors de la déconnexion Admin:", error);
    } finally {
      setAdminToken("");
      setAdminOverview(null);
      setAdminUsers([]);
      setAdminWithdrawals([]);
      setAdminDeposits([]);
      setSelectedUser(null);
      setSelectedHistory([]);
      setAdminPassword("");
      setLoginMode("user");
      setMessage("");
      window.history.replaceState({}, "", "/");
    }
  }

  if (registrationSuccess) {
    return (
      <div className="app">
        <header>
          <div className="brand-header">
            <img src="/logo.svg" alt="APP INVESTISSEMENT Logo" />
          </div>
        </header>
        <main>
          <section className="page-card">
            <h2>Inscription réussie !</h2>
            <p>Votre compte a été créé avec succès.</p>
            <p>Vous pouvez maintenant vous connecter à APP INVESTISSEMENT.</p>
            <button onClick={() => {
              setRegistrationSuccess(false);
              sessionStorage.removeItem("registration_success");
              window.history.replaceState({}, "", "/");
            }}>
              Retour à l'accueil
            </button>
          </section>
        </main>
        <footer>© 2026 APP INVESTISSEMENT</footer>
      </div>
    );
  }

  return (
    <div className="app">
      <header>
        <div className="brand-header">
          <img src="/logo.svg" alt="APP INVESTISSEMENT Logo" />
          
        </div>

      </header>

      <main>
        {!user && !adminToken && (
          <>

            {loginMode === "user" ? (
              <>
                {showRegister ? (
                  <>
                    <h2>{t.register}</h2>

                    <form onSubmit={register}>
                      <input
                        type="text"
                        placeholder={t.fullName}
                        value={fullname}
                        onChange={(e) => setFullname(e.target.value)}
                        required
                      />

                      <input
                        type="tel"
                        placeholder={t.phone}
                        value={registerPhone}
                        onChange={(e) => setRegisterPhone(e.target.value)}
                        required
                      />

                      <input
                        type="password"
                        placeholder={t.password}
                        value={registerPassword}
                        onChange={(e) => setRegisterPassword(e.target.value)}
                        minLength={8}
                        required
                      />

                      <input
                        type="text"
                        placeholder={t.referralCode}
                        value={referralCode}
                        onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                      />

                      <button type="submit" disabled={loading}>
                        {loading ? "..." : t.createAccount}
                      </button>
                    </form>

                    <button type="button" onClick={() => {
                      setShowRegister(false);
                      setMessage("");
                    }}>
                      {t.backToLogin}
                    </button>
                  </>
                ) : (
                  <>


                    <form onSubmit={login}>
                      <input
                        type="tel"
                        placeholder={t.phone}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        required
                      />

                      <input
                        type="password"
                        placeholder={t.password}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                      />

                      <button type="submit" disabled={loading}>
                        {loading ? "..." : t.login}
                      </button>
                    </form>

                    <button className="create-account-small" type="button" onClick={() => {
                      setShowRegister(true);
                      setMessage("");
                    }}>
                      {t.createAccount}
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                <h2>{t.adminLogin}</h2>

                <form onSubmit={adminLogin}>
                  <input
                    type="password"
                    placeholder={t.adminPassword}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    required
                  />

                  <button type="submit" disabled={loading}>
                    {loading ? "..." : t.adminLogin}
                  </button>
                </form>
              </>
            )}
          </>
        )}

        {user && (
          <>

            {activePage === "home" && (
              <section className="page-card page-home new-dashboard">
  <div className="dashboard-header">
    <div>
      <h2>APP INVESTISSEMENT</h2>
      <p>{t.welcome}, {user.fullname}!</p>
      <small>{t.phone}: {user.phone}</small>
    </div>
    <span className="dashboard-avatar">👤</span>
  </div>

  <div className="balance-card">
    <p>{t.totalBalance}</p>
    <h1>{Number(wallet?.wallet?.balance || 0).toLocaleString("fr-FR")} FCFA</h1>
    <small>{t.dashboardSubtitle}</small>
  </div>

  <div className="dashboard-stats">
    <div className="dashboard-stat">
      <span>💰</span>
      <p>{t.invested}</p>
      <h3>{total.toLocaleString("fr-FR")} FCFA</h3>
    </div>
    <div className="dashboard-stat">
      <span>📈</span>
      <p>{t.profit}</p>
      <h3>0 FCFA</h3>
    </div>
  </div>

  <h3 className="dashboard-section-title">{t.accountActions}</h3>

  <div className="dashboard-actions">
    {[
      ["deposit", "💳", t.deposit],
      ["invest", "📈", t.investTitle],
      ["withdraw", "💸", t.withdrawTitle],
      ["search", "🔍", t.searchTitle],
      ["community", "👥", t.communityTitle],
    ].map(([page, icon, label]) => (
      <button
        type="button"
        className="dashboard-action"
        key={page}
        onClick={() => setActivePage(page)}
      >
        <span>{icon}</span>
        <strong>{label}</strong>
      </button>
    ))}
  </div>


  <div className="community-card invite-card">
    <h3>
      {language === "fr" ? "Inviter des amis" :
       language === "ar" ? "دعوة الأصدقاء" : "Inviter des amis"}
    </h3>

    <p>
      {language === "fr" ? "Partagez votre lien personnel avec vos amis." :
       language === "ar" ? "شارك رابط دعوتك الشخصي مع أصدقائك." :
       "Partagez votre lien personnel avec vos amis."}
    </p>

    <p>
      {t.yourReferralCode}: <strong>{user?.referralCode || "—"}</strong>
    </p>

    <div className="stat-card">
      <h3>
        {language === "fr" ? "Personnes invitées" :
         language === "ar" ? "الأشخاص المدعوون" :
         "Mutanen da ka gayyata"}
      </h3>
      <strong>{referralCount}</strong>
    </div>

    <button type="button" onClick={copyReferralLink}>
      {language === "fr" ? "Copier le lien" :
       language === "ar" ? "نسخ الرابط" : "Copier le lien"}
    </button>

    <button type="button" onClick={shareReferral}>
      {language === "fr" ? "Partager le lien" :
       language === "ar" ? "مشاركة الرابط" : "Partager le lien"}
    </button>
  </div>

</section>
            )}

            {activePage === "deposit" && (
        <section className="page-card page-deposit">
          <h2>{t.deposit}</h2>
          <p>{t.depositIntro}</p>

          {depositStep === 1 && (
            <div className="stat-card">
              <h3>
                {language === "fr" ? "Choisissez le moyen de paiement" :
                 language === "ar" ? "اختر طريقة الدفع" :
                 "Zaɓi hanyar biyan kuɗi"}
              </h3>

              <select
                value={depositMethod}
                onChange={(e) => setDepositMethod(e.target.value)}
              >
                <option value="nita">NITA</option>
                <option value="amana">AMANA</option>
              </select>

              <button type="button" onClick={() => {
                setMessage("");
                setDepositStep(2);
              }}>
                {language === "fr" ? "Suivant" :
                 language === "ar" ? "التالي" : "Gaba"}
              </button>
            </div>
          )}

          {depositStep === 2 && (
            <div className="stat-card">
              <button type="button" className="back-button"
                onClick={() => setDepositStep(1)}>
                ← {language === "fr" ? "Retour" :
                   language === "ar" ? "رجوع" : "Komawa"}
              </button>

              <h3>
                {language === "fr" ? "Informations du bénéficiaire" :
                 language === "ar" ? "معلومات المستفيد" :
                 "Bayanan mai karɓar kuɗi"}
              </h3>

              <p>
                {language === "fr" ? "Moyen de paiement :" :
                 language === "ar" ? "طريقة الدفع :" :
                 "Hanyar biya :"} <strong>{depositMethod.toUpperCase()}</strong>
              </p>

              <p>
                {language === "fr" ? "Numéro de compte :" :
                 language === "ar" ? "رقم الحساب :" :
                 "Lambar asusu :"}
              </p>
              <h2>86707473</h2>

              <p>
                {language === "fr" ? "Nom du bénéficiaire :" :
                 language === "ar" ? "اسم المستفيد :" :
                 "Sunan mai karɓa :"}
              </p>
              <h3>Abdou Salam Moudi</h3>

              <h3>{t.depositAmount}</h3>
              <input
                type="number"
                min="1000"
                max="1000000"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                placeholder={`${t.example}: 2000`}
              />

              <button type="button" onClick={() => {
                const value = Number(depositAmount);
                if (!Number.isSafeInteger(value) || value < 1000 || value > 1000000) {
                  setMessage("Dole kuɗin dépôt ya kasance daga 1,000 zuwa 1,000,000 FCFA.");
                  return;
                }
                setMessage("");
                setDepositStep(3);
              }}>
                {language === "fr" ? "Suivant" :
                 language === "ar" ? "التالي" : "Gaba"}
              </button>
            </div>
          )}

          {depositStep === 3 && (
            <div className="stat-card">
              <button type="button" className="back-button"
                onClick={() => {
                  setMessage("");
                  setDepositStep(2);
                }}>
                ← {language === "fr" ? "Retour" :
                   language === "ar" ? "رجوع" : "Komawa"}
              </button>

              <p>
                {language === "fr" ? "Montant :" :
                 language === "ar" ? "المبلغ :" :
                 "Adadin kuɗi :"} <strong>{depositAmount} FCFA</strong>
              </p>

              <h3>{t.chooseReceipt}</h3>
              <input
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                onChange={(e) => {
                  setDepositReceipt(e.target.files?.[0] || null);
                  setMessage("");
                }}
              />

              {depositReceipt && (
                <p>{t.fileChosen}: {depositReceipt.name}</p>
              )}

              <button
                type="button"
                onClick={requestDeposit}
                disabled={loading}
              >
                {loading ? "..." : t.continue}
              </button>
            </div>
          )}
        </section>
      )}

      {activePage === "invest" && (
        <section className="page-card page-invest">
          <h2>{t.investTitle}</h2>
          <p>{t.choosePlan}</p>

          <div className="amount-options">
            {[
              { id: "P1", label: t.planP1, range: "2,000–100,000 FCFA" },
              { id: "P2", label: t.planP2, range: "100,001–500,000 FCFA" },
              { id: "P3", label: t.planP3, range: "500,001–1,000,000 FCFA" },
            ].map((tier) => (
              <button
                type="button"
                key={tier.id}
                className={selectedTier === tier.id ? "selected" : ""}
                onClick={() => {
                  setSelectedTier(tier.id);
                  setAmount("");
                }}
              >
                <strong>{tier.label}</strong>
                <br />
                <small>{tier.range}</small>
              </button>
            ))}
          </div>

          <h3>{t.chooseAmount}</h3>
          <div className="amount-options">
            {(selectedTier === "P1"
              ? [2000, 5000, 10000, 20000, 50000, 70000, 80000, 100000]
              : selectedTier === "P2"
                ? [100001, 150000, 200000, 250000, 300000, 350000, 400000, 500000]
                : [500001, 600000, 700000, 750000, 800000, 850000, 900000, 1000000]
            ).map((value) => (
              <button
                type="button"
                key={value}
                className={Number(amount) === value ? "selected" : ""}
                onClick={() => setAmount(String(value))}
              >
                {value.toLocaleString("fr-FR")} FCFA
              </button>
            ))}
          </div>

          <p>{t.selectedAmount}: <strong>{amount ? Number(amount).toLocaleString("fr-FR") : "—"} FCFA</strong></p>

          <div className="stat-card investment-profit-estimate">
            <h3>{t.estimatedTotalProfit}</h3>
            {selectedWeeklyRate === null ? (
              <p>{t.ratesLoading}</p>
            ) : (
              <>
                <p>{t.estimatedWeeklyProfit}: <strong>{amount ? estimatedWeeklyProfit.toLocaleString("fr-FR") : "—"} FCFA</strong> ({selectedWeeklyRate}%)</p>
                <p>{t.estimatedTotalProfit}: <strong>{amount ? estimatedTotalProfit.toLocaleString("fr-FR") : "—"} FCFA</strong></p>
                <p>{t.estimatedFinalAmount}: <strong>{amount ? (Number(amount) + estimatedTotalProfit).toLocaleString("fr-FR") : "—"} FCFA</strong></p>
                <small>{t.simulationNotice}</small>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => addInvestment()}
            disabled={loading || !amount}
          >
            {loading ? "..." : t.addInvestment}
          </button>

          <div className="stat-card">
            <h3>{t.tierDetails} {selectedTier}</h3>
            <p>
              {selectedTier === "P1"
                ? t.duration7
                : selectedTier === "P2"
                  ? t.duration14
                  : t.duration30}
            </p>
            <small>{t.simulationNotice}</small>
          </div>
        </section>
      )}

            {activePage === "withdraw" && (
              <section className="page-card page-withdraw">
                <h2>{t.withdrawTitle}</h2>
                <p>{t.demoWarning}</p>

                <div className="stat-card">
                  <h3>
                    {t.withdrawEligibility}
                  </h3>
                  <p>
                    {t.withdrawMinimum}
                  </p>
                  {withdrawalEligibility &&
                  Number.isFinite(Number(withdrawalEligibility.waitingDays)) &&
                  withdrawalEligibility.eligibleDate &&
                  !Number.isNaN(new Date(withdrawalEligibility.eligibleDate).getTime()) ? (
                    <>
                      <p>
                        {t.waitingTime}
                        {" "}{withdrawalEligibility.waitingDays} {t.days}
                      </p>
                      <p>
                        {t.eligibleDate}
                        {" "}
                        {new Date(withdrawalEligibility.eligibleDate).toLocaleString(
                          language === "fr" ? "fr-FR" : language === "ar" ? "ar" : "fr-FR"
                        )}
                      </p>
                      <p>
                        {withdrawalEligibility.eligible
                          ? t.waitingComplete
                          : t.waitingIncomplete}
                      </p>
                    </>
                  ) : (
                    <p>{t.noInvestmentData}</p>
                  )}
                </div>

                <form onSubmit={requestWithdrawal}>
                  <input
                    type="number"
                    min="1000"
                    step="1"
                    placeholder={t.withdrawAmount}
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    required
                  />
                  <select
                    value={withdrawMethod}
                    onChange={(e) => setWithdrawMethod(e.target.value)}
                  >
                    <option value="mobile_money">NITA</option>
                    <option value="bank">AMANA</option>
                  </select>
                  <input
                    type="text"
                    placeholder={t.accountNumber}
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    required
                  />
                  <button type="submit" disabled={loading}>
                    {loading ? "..." : t.requestWithdrawal}
                  </button>
                </form>
              
                <div className="stat-card">
                  <h3>{t.principalTitle}</h3>
                  <p>
                    {t.principalInfo}
                  </p>
                  <p>
                    {t.unclaimedInfo}
                  </p>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={requestPrincipalWithdrawal}
                  >
                    {loading ? "..." : t.requestPrincipal}
                  </button>
                  <small>
                    {t.simulationNotice}
                  </small>
                </div>

                <div className="stat-card">
                  <h3>{t.weeklyAvailable}</h3>
                  <strong>{Number(availableProfit).toLocaleString("fr-FR")} FCFA</strong>
                  <p>{t.weeklyCalculated}</p>
                  <button type="button" disabled={loading || Number(availableProfit) <= 0}
                    onClick={requestProfitWithdrawal}>
                    {loading ? "..." : t.requestProfit}
                  </button>
                  <small>{t.simulationNotice}</small>
                </div>
</section>
            )}

            {activePage === "search" && (
              <section className="page-card page-search">
                <h2>{t.searchTitle}</h2>
                <input
                  type="text"
                  placeholder={t.searchPlaceholder}
                  value={transactionSearch}
                  onChange={(e) => setTransactionSearch(e.target.value)}
                />
                <h3>{t.foundInvestments}</h3>
                {investments.filter(item =>
                  String(item.amount).includes(transactionSearch.trim())
                ).map(item => (
                  <div className="stat-card" key={item.id}>
                    <p>{Number(item.amount).toLocaleString("fr-FR")} FCFA</p>
                    <p>{item.created_at}</p>
                  </div>
                ))}
                <h3>{t.withdrawalRequests}</h3>
                {withdrawals.filter(item =>
                  String(item.amount).includes(transactionSearch.trim()) ||
                  String(item.account_number).includes(transactionSearch.trim())
                ).map(item => (
                  <div className="stat-card" key={item.id}>
                    <p>{Number(item.amount).toLocaleString("fr-FR")} FCFA</p>
                    <p>
                      {t.receiverNumber} <strong>{item.account_number}</strong>
                    </p>
                    <p>{statusLabel(item.status)}</p>
                  </div>
                ))}
              </section>
            )}

            {activePage === "history" && (
              <section className="page-card page-history">
                <h2>{t.historyNav}</h2>
                <h3>{t.history}</h3>
                {investments.length === 0 ? <p>{t.empty}</p> :
                  investments.map(item => (
                  <div className="stat-card" key={item.id}>
                    <strong>{Number(item.amount).toLocaleString("fr-FR")} FCFA</strong>
                    <p>{t.historyFormula} : {item.tier || t.oldInvestment}</p>
                    {item.duration_days ? <p>{t.historyDuration} : {item.duration_days} {language === "ha" ? "kwanaki" : language === "ar" ? "يومًا" : "jours"}</p> : null}
                    {item.weekly_profit_rate != null ? <p>{t.historyRate} : {item.weekly_profit_rate}%</p> : null}
                    {item.maturity_date ? <p>{t.historyMaturity} : {new Date(item.maturity_date).toLocaleDateString(language === "ha" ? "ha-NE" : language === "ar" ? "ar" : "fr-FR")}</p> : null}
                    <p>{t.historyDate} : {item.created_at}</p>
                  </div>
                ))
                }

                <h3>{t.profitHistory}</h3>
                {profitHistory.length === 0 ? (
                  <p>{t.noProfitHistory}</p>
                ) : profitHistory.map(item => (
                  <div className="stat-card" key={item.id}>
                    <strong>{Number(item.amount).toLocaleString("fr-FR")} FCFA</strong>
                    <p>{t.week} : {item.period_number}</p>
                    <p>{t.status} : {item.status === "available" ? t.availableStatus : item.status === "pending" ? t.waitingStatus : item.status === "paid" ? t.paidSimulation : item.status}</p>
                    <p>{item.created_at}</p>
                  </div>
                ))}
                <h3>{t.withdrawalHistory}</h3>
                {withdrawals.length === 0 ? <p>{t.noWithdrawals}</p> :
                  withdrawals.map(item => (
                    <div className="stat-card" key={item.id}>
                      <strong>{Number(item.amount).toLocaleString("fr-FR")} FCFA</strong>
                      <p>{t.paymentMethodLabel} {item.method === "bank" ? "AMANA" : "NITA"}</p>
                      <p>{t.receiverNumber} {item.account_number}</p>
                      <p>{t.statusLabelText} {statusLabel(item.status)}</p>
                      <p>
                        {item.status === "pending"
                          ? t.waitingAdmin
                          : item.status === "approved"
                            ? t.withdrawApproved
                            : item.status === "paid"
                              ? t.withdrawPaid
                              : item.status === "rejected"
                                ? t.withdrawRejected
                                : t.unknownStatus}
                      </p>
                      <p>{item.created_at}</p>
                    </div>
                  ))
                }
              </section>
            )}

            {activePage === "community" && (
        <section className="page-card page-community">
          <h2>{t.communityTitle}</h2>
          <p>{t.communityIntro}</p>

          <div className="community-card whatsapp-card">
            <h3>WhatsApp Group</h3>
            <p>{t.whatsappInfo}</p>
            <button type="button" disabled>{t.comingSoon}</button>
          </div>

          <div className="community-card telegram-card">
            <h3>Telegram Channel</h3>
            <p>{t.telegramInfo}</p>
            <a
              className="community-link"
              href="https://t.me/appinvestissementniger"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t.telegramJoin}
            </a>
          </div>
        </section>
      )}

      {activePage === "profile" && (
              <section className="page-card page-profile">
                <h2>{t.profileTitle}</h2>
                <div className="stat-card">
                  <h3>{user.fullname}</h3>
                  <p>{t.phone}: {user.phone}</p>
                  <p>APP INVESTISSEMENT</p>
                </div>
                <button onClick={logout}>{t.logout}</button>
              </section>
            )}

            {activePage === "settings" && (
              <section className="page-card page-settings">
                <h2>{t.settingsTitle}</h2>
                <h3>{t.language}</h3>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                >
                  <option value="ha">Hausa</option>
                  <option value="fr">Français</option>
                  <option value="ar">العربية</option>
                </select>

                <div className="stat-card">
                  <h3>{t.appUpdateTitle}</h3>
                  <p>{t.appUpdateDescription}</p>
                  <a
                    href="https://github.com/aminougb79-oss/App-INVESTISSEMENT/releases/latest/download/APP-INVESTISSEMENT.apk"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t.downloadApk}
                  </a>
                </div>
              </section>
            )}

            {!adminToken && (
<nav className="app-bottom-nav">
              <button type="button" onClick={() => setActivePage("home")}>
                <span>🏠</span>
                <small>{t.home}</small>
              </button>
              <button type="button" onClick={() => setActivePage("history")}>
                <span>🕘</span>
                <small>{t.historyNav}</small>
              </button>
              <button type="button" onClick={() => setActivePage("profile")}>
                <span>👤</span>
                <small>{t.profileNav}</small>
              </button>
              <button type="button" onClick={() => setActivePage("settings")}>
                <span>⚙️</span>
                <small>{t.settingsNav}</small>
              </button>
            </nav>
)}
            </>
        )}


                    {adminToken && (
  <>
    {adminPage === "settings" && (
      <div className="investment-card">
    <h3>{t.adminSettingsTitle}</h3>

    <form onSubmit={saveAdminSettings}>
      <h4>{t.investmentLimits}</h4>

    <label>{t.minInvestmentLabel}</label>
    <input
      type="number"
      value={adminSettings.min_investment}
      onChange={(e) => setAdminSettings({
        ...adminSettings,
        min_investment: e.target.value
      })}
    />

    <label>{t.maxInvestmentLabel}</label>
    <input
      type="number"
      value={adminSettings.max_investment}
      onChange={(e) => setAdminSettings({
        ...adminSettings,
        max_investment: e.target.value
      })}
    />

    <h4>{t.weeklyProfitSettings}</h4>

    <label>{t.profitP1}</label>
    <input
      type="number"
      min="0"
      max="100"
      step="0.01"
      value={adminSettings.p1_profit_rate}
      onChange={(e) => setAdminSettings({
        ...adminSettings,
        p1_profit_rate: e.target.value
      })}
    />

    <label>{t.profitP2}</label>
    <input
      type="number"
      min="0"
      max="100"
      step="0.01"
      value={adminSettings.p2_profit_rate}
      onChange={(e) => setAdminSettings({
        ...adminSettings,
        p2_profit_rate: e.target.value
      })}
    />

    <label>{t.profitP3}</label>
    <input
      type="number"
      min="0"
      max="100"
      step="0.01"
      value={adminSettings.p3_profit_rate}
      onChange={(e) => setAdminSettings({
        ...adminSettings,
        p3_profit_rate: e.target.value
      })}
    />

    <label>{t.profitRateLabel}</label>
    <input
      type="number"
      min="0"
      max="100"
      value={adminSettings.profit_rate}
      onChange={(e) => setAdminSettings({
        ...adminSettings,
        profit_rate: e.target.value
      })}
    />

    <label>{t.profitPeriodLabel}</label>
    <select
      value={adminSettings.profit_period}
      onChange={(e) => setAdminSettings({
        ...adminSettings,
        profit_period: e.target.value
      })}
    >
      <option value="monthly">{t.monthly}</option>
      <option value="quarterly">{t.quarterly}</option>
      <option value="annually">{t.annually}</option>
    </select>

    <label>
  <input
    type="checkbox"
    checked={adminSettings.nita_enabled === "1"}
    onChange={(e) => setAdminSettings({
      ...adminSettings,
      nita_enabled: e.target.checked ? "1" : "0"
    })}
  />
  {t.enableNita}
</label><h4>{t.nitaDetails}</h4>
    <input
      placeholder={t.nitaAccountName}
      value={adminSettings.nita_name}
      onChange={(e) => setAdminSettings({
        ...adminSettings,
        nita_name: e.target.value
      })}
    />
    <input
      placeholder={t.nitaAccountNumber}
      value={adminSettings.nita_account}
      onChange={(e) => setAdminSettings({
        ...adminSettings,
        nita_account: e.target.value
      })}
    />

    <label>
  <input
    type="checkbox"
    checked={adminSettings.amana_enabled === "1"}
    onChange={(e) => setAdminSettings({
      ...adminSettings,
      amana_enabled: e.target.checked ? "1" : "0"
    })}
  />
  {t.enableAmana}
</label><h4>{t.amanaDetails}</h4>
    <input
      placeholder={t.amanaAccountName}
      value={adminSettings.amana_name}
      onChange={(e) => setAdminSettings({
        ...adminSettings,
        amana_name: e.target.value
      })}
    />
    <input
      placeholder={t.amanaAccountNumber}
      value={adminSettings.amana_account}
      onChange={(e) => setAdminSettings({
        ...adminSettings,
        amana_account: e.target.value
      })}
    />

    <button type="submit" disabled={loading}>
      {t.saveSettings}
    </button>
  </form>
</div>
)}

<h2>{t.admin}</h2>
<div className="admin-menu">
  <button type="button" onClick={() => setAdminPage("home")}>
    🏠 {t.adminHome}
  </button>

  <button type="button" onClick={() => setAdminPage("users")}>
    👥 {t.adminUsers}
  </button>

  <button type="button" onClick={() => setAdminPage("deposits")}>
    💰 {t.adminDeposits}
  </button>

  <button type="button" onClick={() => setAdminPage("withdrawals")}>
    🏦 {t.adminWithdrawals}
  </button>

  <button type="button" onClick={() => setAdminPage("investments")}>
    📈 {t.adminInvestments}
  </button>

  <button type="button" onClick={() => setAdminPage("reports")}>
    📊 {t.adminReports}
  </button>

  <button type="button" onClick={() => setAdminPage("settings")}>
    ⚙️ {t.adminSettings}
  </button>
</div>
            <button onClick={adminLogout}>
              {t.adminLogout}
            </button>

            {adminPage === "home" && adminOverview && (
              <>
                <div className="investment-card">
                  <h3>{t.users}</h3>
                  <h2>{adminOverview.totalUsers}</h2>
                </div>

                <div className="investment-card">
                  <h3>{t.totalInvestments}</h3>
                  <h2>{adminOverview.totalInvestments}</h2>
                </div>

                <div className="investment-card">
                  <h3>{t.totalCapital}</h3>
                  <h2>
                    {Number(adminOverview.totalCapital).toLocaleString("fr-FR")}
                    {" FCFA"}
                  </h2>
                </div>
              </>
            )}

            {adminPage === "withdrawals" && (
            <div className="investment-card">
              <h3>{t.adminWithdrawals}</h3>

              {adminWithdrawals.length === 0 ? (
                <p>{t.noRequests}</p>
              ) : (
                adminWithdrawals.map((item) => (
                  <div className="investment-card" key={item.id}>
                    <h3>{item.fullname}</h3>
                    <p>{t.phone}: {item.phone}</p>
                    <p>
                      {Number(item.amount).toLocaleString("fr-FR")} FCFA
                    </p>
                    <p>
                      {item.method === "bank" ? t.bank : t.mobileMoney}
                    </p>
                    <p>{item.account_number}</p>
                    <p>{statusLabel(item.status)}</p>
                    <p>{item.created_at}</p>

                    {item.status === "pending" && (
                      <>
                        <button
                          onClick={() => reviewWithdrawal(item.id, "approved")}
                          disabled={loading}
                        >
                          {t.approve}
                        </button>

                        <button
                          onClick={() => reviewWithdrawal(item.id, "rejected")}
                          disabled={loading}
                        >
                          {t.reject}
                        </button>
                      </>
                    )}

                    {item.status === "approved" && (
                      <button
                        onClick={() => reviewWithdrawal(item.id, "paid")}
                        disabled={loading}
                      >
                        {t.markPaid}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            )}

            {adminPage === "deposits" && (
              <div className="investment-card">
                <h3>💰 {t.depositRequests}</h3>

                {adminDeposits.length === 0 ? (
                  <p>{t.noDepositRequests}</p>
                ) : (
                  adminDeposits.map((item) => (
                    <div className="investment-card" key={item.id}>
                      <h3>{item.fullname}</h3>
                      <p>{t.phoneLabel}: {item.phone}</p>
                      <p>
                        {t.amountLabel}: {Number(item.amount).toLocaleString("fr-FR")} FCFA
                      </p>
                      <p>{t.paymentMethod}: {item.method?.toUpperCase()}</p>
                      <p>{t.statusLabelText} {item.status}</p>
                      <p>{t.requestDate}: {item.created_at}</p>
                      <p>
                        {t.receiptLabel}: {item.receipt_path ? t.receiptUploaded : t.noReceipt}
                      </p>
                      {item.receipt_path && (
                        <button onClick={() => viewDepositReceipt(item.id)}>
                          👁️ {t.viewReceipt}
                        </button>
                      )}

                      {item.status === "pending" && (
                        <>
                          <button
                            onClick={() => reviewDeposit(item.id, "approved")}
                            disabled={loading}
                          >
                            ✓ {t.approveAction}
                          </button>

                          <button
                            onClick={() => reviewDeposit(item.id, "rejected")}
                            disabled={loading}
                          >
                            ✕ {t.rejectAction}
                          </button>
                        </>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {adminPage === "users" && (
              <>
            {selectedUser ? (
              <>
                <h3>{t.history}: {selectedUser.fullname}</h3>
                <p>{t.phone}: {selectedUser.phone}</p>

                <button onClick={() => setSelectedUser(null)}>
                  {t.back}
                </button>

                {selectedHistory.length === 0 ? (
                  <p>{t.empty}</p>
                ) : (
                  selectedHistory.map((item) => (
                    <div className="investment-card" key={item.id}>
                      <strong>
                        {Number(item.amount).toLocaleString("fr-FR")} FCFA
                      </strong>
                      <p>{item.created_at}</p>
                    </div>
                  ))
                )}
              </>
            ) : (
              <>
                <h3>{t.userList}</h3>

                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={t.searchUsers}
                />

                {adminUsers.length === 0 ? (
                  <p>{t.noUsers}</p>
                ) : filteredAdminUsers.length === 0 ? (
                  <p>{t.noResults}</p>
                ) : (
                  filteredAdminUsers.map((item) => (
                    <div className="investment-card" key={item.id}>
                      <h3>{item.fullname}</h3>
                      <p>{t.phone}: {item.phone}</p>
                      <p>{t.count}: {item.investmentCount}</p>
                      <p>
                        {t.invested}:{" "}
                        {Number(item.totalInvestment).toLocaleString("fr-FR")}
                        {" FCFA"}
                      </p>

                      <button
                        onClick={() => viewUserHistory(item)}
                        disabled={loading}
                      >
                        {t.viewHistory}
                      </button>
                    </div>
                  ))
                )}
              </>
            )}

              </>
            )}
            <p>{t.notice}</p>
          </>
        )}

        {message && <p>{message}</p>}
      </main>

      <footer>© 2026 APP INVESTISSEMENT</footer>
    </div>
  );
}

export default App;
