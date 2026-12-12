import type { GeneratedQuestionPaper } from '../types/question';

export const SAMPLE_QUESTION_PAPER: GeneratedQuestionPaper = {
  id: 'sample-science-nctb-01',
  createdAt: '2026-12-11T10:00:00.000Z',
  institutionName: 'জাতীয় শিক্ষাক্রম মডেল মাধ্যমিক বিদ্যালয়',
  examTitle: 'অর্ধবার্ষিক মডেল মূল্যায়ন পরীক্ষা',
  classLevel: '৯ম-১০ম শ্রেণি (এসএসসি)',
  subject: 'পদার্থবিজ্ঞান',
  chapter: 'কাজ, ক্ষমতা ও শক্তি এবং আলোর প্রতিফলন',
  setCode: 'সেট - ক',
  duration: '১ ঘণ্টা ৩০ মিনিট',
  totalMarks: 31,
  curriculumNote:
    'জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB) এর ৯ম-১০ম শ্রেণির পদার্থবিজ্ঞান পাঠ্যবইয়ের শিখনফল অনুযায়ী প্রণীত (২০% সহজ, ৩০% মধ্যমান, ৫০% কঠিন এবং ৩০%+ চিত্রযুক্ত)।',
  isScience: true,
  isMath: false,
  isEnglish: false,
  summary: {
    easyCount: 2,
    mediumCount: 3,
    hardCount: 5,
    easyPercent: 20,
    mediumPercent: 30,
    hardPercent: 50,
    diagramCount: 4,
    totalQuestions: 10,
    diagramPercent: 40,
  },
  cqQuestions: [
    {
      id: 'sample-cq-1',
      number: 1,
      difficulty: 'কঠিন',
      topicTag: 'যান্ত্রিক শক্তির সংরক্ষণশীলতা',
      stem: 'চিত্রে $5\\text{ kg}$ ভরের একটি বস্তু $A$ বিন্দু ($h = 20\\text{ m}$ উচ্চতা) থেকে মুক্তভাবে নিচে পড়ছে। পথে $B$ বিন্দুটির অবস্থান ভূমি থেকে $8\\text{ m}$ উচ্চতায় অবস্থিত। (অভিকর্ষজ ত্বরণ $g = 9.8\\text{ m s}^{-2}$)',
      diagramCaption: 'চিত্র ১: মুক্তভাবে পড়ন্ত বস্তুর উচ্চতা ও বিন্দুসমূহ',
      svgDiagram: `<svg viewBox="0 0 420 220" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="420" height="220" fill="#ffffff"/>
  <line x1="60" y1="190" x2="360" y2="190" stroke="#0f172a" stroke-width="2.5"/>
  <text x="305" y="208" font-size="12" fill="#475569">ভূমি (C বিন্দু)</text>
  <line x1="150" y1="30" x2="150" y2="190" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>
  <circle cx="150" cy="36" r="10" fill="#0284c7" stroke="#0f172a" stroke-width="2"/>
  <text x="168" y="40" font-size="13" font-weight="600" fill="#0f172a">A (m = 5 kg)</text>
  <circle cx="150" cy="126" r="8" fill="#059669" stroke="#0f172a" stroke-width="1.8"/>
  <text x="168" y="130" font-size="13" font-weight="600" fill="#0f172a">B বিন্দু</text>
  <circle cx="150" cy="190" r="5" fill="#0f172a"/>
  <text x="166" y="182" font-size="12" fill="#0f172a">C (ভূমি)</text>
  <line x1="95" y1="36" x2="95" y2="190" stroke="#0f172a" stroke-width="1.5"/>
  <line x1="88" y1="36" x2="102" y2="36" stroke="#0f172a" stroke-width="1.5"/>
  <line x1="88" y1="190" x2="102" y2="190" stroke="#0f172a" stroke-width="1.5"/>
  <text x="42" y="116" font-size="12" fill="#0f172a">h = 20 m</text>
  <line x1="280" y1="126" x2="280" y2="190" stroke="#059669" stroke-width="1.5"/>
  <line x1="273" y1="126" x2="287" y2="126" stroke="#059669" stroke-width="1.5"/>
  <line x1="273" y1="190" x2="287" y2="190" stroke="#059669" stroke-width="1.5"/>
  <text x="292" y="162" font-size="12" fill="#065f46">h₂ = 8 m</text>
</svg>`,
      subQuestions: [
        {
          label: 'ক',
          cognitiveLevel: 'জ্ঞানমূলক',
          marks: 1,
          question: 'বিভব শক্তি কাকে বলে?',
          handNote: {
            coreIdea: 'কোনো বস্তুকে তার স্বাভাবিক অবস্থান বা অবস্থা থেকে অন্য কোনো অবস্থান বা অবস্থায় নিলে কাজ করার যে সামর্থ্য অর্জিত হয়, তাকে বিভব শক্তি বলে।',
            explanation: 'সহজ কথায়: কোনো বস্তুকে মাটি থেকে উপরে তুললে বা স্প্রিং সংকুচিত করলে তার ভেতর যে শক্তি জমা থাকে, সেটিই বিভব শক্তি।',
            bulletPoints: [
              'সূত্র: $E_p = mgh$ (উচ্চতার জন্য)',
              'একক: জুল ($\\text{J}$)',
              'এটি বস্তুর অবস্থানের ওপর নির্ভর করে',
            ],
            memoryTip: 'বিভব = অবস্থানগত জমা শক্তি (Potential)।',
          },
        },
        {
          label: 'খ',
          cognitiveLevel: 'অনুধাবনমূলক',
          marks: 2,
          question: 'বস্তু নিচে পড়ার সময় এর বিভব শক্তি কমতে থাকে কেন? ব্যাখ্যা করো।',
          handNote: {
            coreIdea: 'উচ্চতা ($h$) কমে যাওয়ার সাথে সাথে বিভব শক্তি ($E_p = mgh$) কমে যায় এবং সেই শক্তি গতিশক্তিতে রূপান্তরিত হয়।',
            explanation: 'বিভব শক্তির সূত্র হলো $E_p = mgh$। বস্তুটি যখন $A$ থেকে নিচে পড়তে থাকে, তখন ভর ($m$) ও অভিকর্ষজ ত্বরণ ($g$) একই থাকলেও ভূমি থেকে উচ্চতা ($h$) ক্রমশ কমতে থাকে। তাই বিভব শক্তি কমতে থাকে।',
            bulletPoints: [
              'শক্তি কখনো ধ্বংস হয় না',
              'কমে যাওয়া বিভব শক্তি বেগ বাড়িয়ে গতিশক্তি ($E_k$) তৈরি করে',
              'মাটিতে নামার মুহূর্তে $h = 0$ হয়, তাই $E_p = 0$ হয়',
            ],
            memoryTip: 'উচ্চতা কমলে বিভব কমে, কিন্তু গতি বাড়ে।',
          },
        },
        {
          label: 'গ',
          cognitiveLevel: 'প্রয়োগমূলক',
          marks: 3,
          question: 'উদ্দীপকের $B$ বিন্দুতে বস্তুটির মোট যান্ত্রিক শক্তি নির্ণয় করো।',
          handNote: {
            coreIdea: '$B$ বিন্দুতে বস্তুটির মোট যান্ত্রিক শক্তি $= 980\\text{ J}$।',
            explanation: 'দেওয়া আছে, ভর $m = 5\\text{ kg}$, $A$ বিন্দুর উচ্চতা $H = 20\\text{ m}$, $B$ বিন্দুর উচ্চতা $h_2 = 8\\text{ m}$।\nধাপ ১: $B$ বিন্দুতে বিভব শক্তি $E_p = mgh_2 = 5 \\times 9.8 \\times 8 = 392\\text{ J}$।\nধাপ ২: বস্তুটি $A$ থেকে $B$-তে নামতে অতিক্রান্ত দূরত্ব $x = 20 - 8 = 12\\text{ m}$।\nধাপ ৩: $B$ বিন্দুতে বেগ $v^2 = 0 + 2gx = 2 \\times 9.8 \\times 12 = 235.2\\text{ m}^2\\text{s}^{-2}$।\nধাপ ৪: $B$ বিন্দুতে গতিশক্তি $E_k = \\frac{1}{2}mv^2 = \\frac{1}{2} \\times 5 \\times 235.2 = 588\\text{ J}$।\nসুতরাং মোট শক্তি $E = E_p + E_k = 392 + 588 = 980\\text{ J}$।',
            bulletPoints: [
              'মোট যান্ত্রিক শক্তি = বিভব শক্তি + গতিশক্তি',
              'অতিক্রান্ত দূরত্ব $x = \\text{উপরের উচ্চতা} - \\text{বর্তমান উচ্চতা}$',
              'উত্তর: $980\\text{ J}$',
            ],
            memoryTip: 'সব বিন্দুতে মোট শক্তি সমান হবে ($m g H = 5 \\times 9.8 \\times 20 = 980\\text{ J}$)—এভাবে উত্তর যাচাই করে নিতে পারো!',
          },
        },
        {
          label: 'ঘ',
          cognitiveLevel: 'উচ্চতর দক্ষতা',
          marks: 4,
          question: '$A$ ও $C$ বিন্দুতে বস্তুটির মোট শক্তি শক্তির সংরক্ষণশীলতা নীতি মেনে চলে কি না—গাণিতিকভাবে বিশ্লেষণ করো।',
          handNote: {
            coreIdea: 'হ্যাঁ, $A$ ও $C$ উভয় বিন্দুতেই মোট শক্তি $980\\text{ J}$ হওয়ায় এটি শক্তির সংরক্ষণশীলতা নীতি মেনে চলে।',
            explanation: '$A$ বিন্দুতে: বস্তুটি স্থির ($v = 0$), তাই গতিশক্তি $E_k = 0$। বিভব শক্তি $E_p = mgH = 5 \\times 9.8 \\times 20 = 980\\text{ J}$। মোট শক্তি $= 980\\text{ J}$।\n$C$ বিন্দুতে (ভূমি): উচ্চতা $h = 0$, তাই বিভব শক্তি $E_p = 0$। ভূমি স্পর্শ করার মুহূর্তে $v^2 = 2gH = 2 \\times 9.8 \\times 20 = 392$। গতিশক্তি $E_k = \\frac{1}{2} \\times 5 \\times 392 = 980\\text{ J}$। মোট শক্তি $= 980\\text{ J}$। যেহেতু $E_A = E_B = E_C = 980\\text{ J}$, তাই শক্তির সংরক্ষণশীলতা নীতি পালিত হয়েছে।',
            bulletPoints: [
              '$A$ বিন্দুতে সবটুকুই বিভব শক্তি ($980\\text{ J}$)',
              '$C$ বিন্দুতে সবটুকুই গতিশক্তি ($980\\text{ J}$)',
              'প্রতিটি বিন্দুতে শক্তির যোগফল অপরিবর্তিত থাকে',
            ],
            memoryTip: '৩টি ধাপ দেখাবে: ১) $A$ বিন্দুর মোট শক্তি, ২) $C$ বিন্দুর মোট শক্তি, ৩) তুলনা ও সিদ্ধান্ত।',
          },
        },
      ],
    },
    {
      id: 'sample-cq-2',
      number: 2,
      difficulty: 'মধ্যমান',
      topicTag: 'অবতল দর্পণে প্রতিবিম্ব',
      stem: 'চিত্রে একটি অবতল দর্পণের প্রধান অক্ষের উপর বক্রতার কেন্দ্র $C$ ও ফোকাস $F$ এর মাঝে একটি লক্ষ্যবস্তু $PQ$ রাখা হয়েছে। দর্পণটির ফোকাস দূরত্ব $10\\text{ cm}$।',
      diagramCaption: 'চিত্র ২: অবতল দর্পণে লক্ষ্যবস্তু PQ এর অবস্থান',
      svgDiagram: `<svg viewBox="0 0 420 210" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="420" height="210" fill="#ffffff"/>
  <line x1="30" y1="120" x2="360" y2="120" stroke="#0f172a" stroke-width="1.8"/>
  <path d="M 320 40 Q 345 120 320 200" fill="none" stroke="#0284c7" stroke-width="3"/>
  <line x1="326" y1="45" x2="335" y2="40" stroke="#64748b" stroke-width="1.2"/>
  <line x1="331" y1="75" x2="340" y2="70" stroke="#64748b" stroke-width="1.2"/>
  <line x1="333" y1="120" x2="342" y2="115" stroke="#64748b" stroke-width="1.2"/>
  <line x1="331" y1="165" x2="340" y2="160" stroke="#64748b" stroke-width="1.2"/>
  <line x1="326" y1="195" x2="335" y2="190" stroke="#64748b" stroke-width="1.2"/>
  <circle cx="332" cy="120" r="3.5" fill="#0f172a"/>
  <text x="342" y="136" font-size="12" font-weight="600" fill="#0f172a">M (মেরু)</text>
  <circle cx="242" cy="120" r="3.5" fill="#059669"/>
  <text x="238" y="138" font-size="12" font-weight="600" fill="#059669">F</text>
  <circle cx="152" cy="120" r="3.5" fill="#059669"/>
  <text x="148" y="138" font-size="12" font-weight="600" fill="#059669">C</text>
  <line x1="195" y1="120" x2="195" y2="72" stroke="#d97706" stroke-width="2.5"/>
  <polygon points="195,66 190,76 200,76" fill="#d97706"/>
  <text x="188" y="138" font-size="12" font-weight="600" fill="#d97706">P</text>
  <text x="188" y="60" font-size="12" font-weight="600" fill="#d97706">Q</text>
</svg>`,
      subQuestions: [
        {
          label: 'ক',
          cognitiveLevel: 'জ্ঞানমূলক',
          marks: 1,
          question: 'প্রধান ফোকাস কাকে বলে?',
          handNote: {
            coreIdea: 'প্রধান অক্ষের সমান্তরাল আলোকরশ্মিগুচ্ছ দর্পণে প্রতিফলিত হয়ে প্রধান অক্ষের যে বিন্দুতে মিলিত হয় (অবতল) বা যে বিন্দু থেকে অপসৃত হচ্ছে বলে মনে হয় (উত্তল), তাকে প্রধান ফোকাস বলে।',
            explanation: 'সহজভাবে, দর্পণের সমান্তরাল রশ্মিগুলো প্রতিফলনের পর অক্ষের যে বিন্দুতে এসে জড়ো হয়, সেটাই ফোকাস বিন্দু ($F$)।',
            bulletPoints: ['প্রতীক: $F$', 'ফোকাস দূরত্ব বক্রতার ব্যাসার্ধের অর্ধেক ($f = \\frac{r}{2}$)'],
          },
        },
        {
          label: 'খ',
          cognitiveLevel: 'অনুধাবনমূলক',
          marks: 2,
          question: 'অবতল দর্পণকে অভিসারী দর্পণ বলা হয় কেন?',
          handNote: {
            coreIdea: 'অবতল দর্পণ সমান্তরাল আলোকরশ্মিগুচ্ছকে প্রতিফলনের পর এক বিন্দুতে (ফোকাসে) কেন্দ্রীভূত করে বলে একে অভিসারী দর্পণ বলে।',
            explanation: 'অভিসারী অর্থ হলো এক বিন্দুতে মিলিত হওয়া। অবতল দর্পণের ভেতরের বাঁকানো তল সমান্তরাল রশ্মিগুলোকে ভেতরের দিকে বাঁকিয়ে একটি নির্দিষ্ট বিন্দু $F$-এ একত্রিত করে।',
            bulletPoints: ['রশ্মি একত্রিত করা = অভিসারী', 'রশ্মি ছড়িয়ে দেওয়া = অপসারী (উত্তল দর্পণ)'],
          },
        },
        {
          label: 'গ',
          cognitiveLevel: 'প্রয়োগমূলক',
          marks: 3,
          question: 'দর্পণটির বক্রতার ব্যাসার্ধ কত? এবং লক্ষ্যবস্তুটি মেরু থেকে কত দূরত্বে থাকতে পারে তা যুক্তিসহ লেখো।',
          handNote: {
            coreIdea: 'দর্পণটির বক্রতার ব্যাসার্ধ $r = 20\\text{ cm}$ এবং বস্তুটির দূরত্ব $10\\text{ cm}$ থেকে $20\\text{ cm}$ এর মধ্যে।',
            explanation: 'দেওয়া আছে, ফোকাস দূরত্ব $f = 10\\text{ cm}$। আমরা জানি, $r = 2f = 2 \\times 10 = 20\\text{ cm}$। চিত্রে $PQ$ বস্তুটি $F$ ($10\\text{ cm}$) এবং $C$ ($20\\text{ cm}$) এর মাঝে আছে। তাই এর দূরত্ব $10\\text{ cm} < u < 20\\text{ cm}$।',
            bulletPoints: ['$r = 2f = 20\\text{ cm}$', '$F$ বিন্দু মেরু থেকে $10\\text{ cm}$ দূরে', '$C$ বিন্দু মেরু থেকে $20\\text{ cm}$ দূরে'],
          },
        },
        {
          label: 'ঘ',
          cognitiveLevel: 'উচ্চতর দক্ষতা',
          marks: 4,
          question: 'চিত্রের অবস্থানে লক্ষ্যবস্তু $PQ$-এর প্রতিবিম্বের অবস্থান, প্রকৃতি ও আকৃতি রশ্মিচিত্রের বর্ণনাসহ বিশ্লেষণ করো।',
          handNote: {
            coreIdea: 'প্রতিবিম্বটি $C$ এর বাইরে (অসীম ও $C$ এর মাঝে), বাস্তব, উল্টো এবং লক্ষ্যবস্তুর চেয়ে আকারে বড় (বিবর্ধিত) হবে।',
            explanation: '১) $Q$ বিন্দু থেকে প্রধান অক্ষের সমান্তরাল একটি রশ্মি প্রতিফলনের পর ফোকাস $F$ দিয়ে যাবে।\n২) অপর একটি রশ্মি ফোকাস $F$ দিয়ে দর্পণে আপতিত হয়ে প্রধান অক্ষের সমান্তরাল হয়ে ফিরে আসবে।\n৩) রশ্মি দুটি বক্রতার কেন্দ্র $C$-এর বাইরে প্রধান অক্ষের নিচে মিলিত হয়ে বাস্তব ও উল্টো বিম্ব গঠন করবে।',
            bulletPoints: [
              'অবস্থান: বক্রতার কেন্দ্র $C$ ও অসীমের মাঝে',
              'প্রকৃতি: বাস্তব ও উল্টো',
              'আকৃতি: লক্ষ্যবস্তুর চেয়ে বড় (বিবর্ধিত)',
            ],
            memoryTip: 'মনে রাখো: $C$ ও $F$-এর মাঝে বস্তু থাকলে বিম্ব হয় উল্টো দিকে দূরে ও বড়!',
          },
        },
      ],
    },
  ],
  shortQuestions: [
    {
      id: 'sample-short-1',
      number: 1,
      difficulty: 'সহজ',
      topicTag: 'ক্ষমতা ও একক',
      marks: 2,
      question: 'ক্ষমতার মাত্রা ও একক লেখো। $1\\text{ ওয়াট}$ বলতে কী বোঝায়?',
      handNote: {
        coreIdea: 'ক্ষমতার একক ওয়াট ($\\text{W}$) এবং মাত্রা $[ML^2T^{-3}]$। $1\\text{ সেকেন্ডে}$ $1\\text{ জুল}$ কাজ করার হারকে $1\\text{ ওয়াট}$ বলে।',
        explanation: 'আমরা জানি, ক্ষমতা $P = \\frac{W}{t}$। যদি $W = 1\\text{ J}$ এবং $t = 1\\text{ s}$ হয়, তবে $P = 1\\text{ J/s} = 1\\text{ W}$।',
        bulletPoints: ['সূত্র: $P = \\frac{W}{t}$', 'একক: জুল/সেকেন্ড বা ওয়াট ($\\text{W}$)', 'মাত্রা: $[ML^2T^{-3}]$'],
      },
    },
    {
      id: 'sample-short-2',
      number: 2,
      difficulty: 'মধ্যমান',
      topicTag: 'তড়িৎ প্রবাহ ও রোধ',
      marks: 2,
      question: 'ওহমের সূত্রটি বিবৃত করো এবং প্রদত্ত বর্তনী থেকে মূল তড়িৎ প্রবাহ $I$ নির্ণয় করো।',
      diagramCaption: 'চিত্র ৩: সরল রোধ বর্তনী',
      svgDiagram: `<svg viewBox="0 0 420 170" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="420" height="170" fill="#ffffff"/>
  <polyline points="90,45 155,45 165,33 175,57 185,33 195,57 205,33 215,57 225,45 330,45 330,130 220,130" fill="none" stroke="#0f172a" stroke-width="2"/>
  <polyline points="200,130 90,130 90,45" fill="none" stroke="#0f172a" stroke-width="2"/>
  <line x1="200" y1="112" x2="200" y2="148" stroke="#0284c7" stroke-width="2.5"/>
  <line x1="220" y1="120" x2="220" y2="140" stroke="#0284c7" stroke-width="4"/>
  <text x="172" y="25" font-size="13" font-weight="600" fill="#0f172a">R = 6 Ω</text>
  <text x="192" y="162" font-size="13" font-weight="600" fill="#0284c7">V = 12 V</text>
</svg>`,
      handNote: {
        coreIdea: 'তাপমাত্রা স্থির থাকলে পরিবাহীর প্রবাহমাত্রা বিভব পার্থক্যের সমানুপাতিক ($V = IR$)। বর্তনীতে $I = 2\\text{ A}$।',
        explanation: 'চিত্র হতে পাই, বিভব পার্থক্য $V = 12\\text{ V}$ এবং রোধ $R = 6\\text{ }\\Omega$। অতএব, $I = \\frac{V}{R} = \\frac{12}{6} = 2\\text{ A}$।',
        bulletPoints: ['ওহমের সূত্র: $I \\propto V$ (স্থির তাপমাত্রায়)', 'সমীকরণ: $V = IR$', 'উত্তর: $2\\text{ অ্যাম্পিয়ার}$'],
      },
    },
    {
      id: 'sample-short-3',
      number: 3,
      difficulty: 'কঠিন',
      topicTag: 'কর্মদক্ষতা',
      marks: 2,
      question: 'একটি মোটরের কর্মদক্ষতা কখনোই $100\\%$ হতে পারে না কেন?',
      handNote: {
        coreIdea: 'ঘর্ষণ, তাপ ও শব্দ হিসেবে শক্তির একটি অংশ অপচয় হয় বলে লভ্য কার্যকর শক্তি সর্বদা প্রদত্ত শক্তির চেয়ে কম হয়।',
        explanation: 'কর্মদক্ষতা $\\eta = \\frac{\\text{লভ্য কার্যকর শক্তি}}{\\text{মোট প্রদত্ত শক্তি}} \\times 100\\%$। যন্ত্র চলার সময় যান্ত্রিক ঘর্ষণে তাপ উৎপন্ন হয়ে শক্তি নষ্ট হয়। তাই লভ্য শক্তি কখনো প্রদত্ত শক্তির সমান হতে পারে না।',
        bulletPoints: ['অপচয়িত শক্তি = প্রদত্ত শক্তি $-$ লভ্য শক্তি', 'বাস্তব সব যন্ত্রেই ঘর্ষণ থাকে', 'তাই $\\eta < 100\\%$ হয়'],
      },
    },
  ],
  mcqQuestions: [
    {
      id: 'sample-mcq-1',
      number: 1,
      difficulty: 'সহজ',
      topicTag: 'শক্তির একক',
      question: 'কাজের এস.আই. (SI) একক কোনটি?',
      options: [
        { label: 'ক', text: 'নিউটন (N)' },
        { label: 'খ', text: 'জুল (J)' },
        { label: 'গ', text: 'ওয়াট (W)' },
        { label: 'ঘ', text: 'প্যাসকেল (Pa)' },
      ],
      correctLabel: 'খ',
      handNote: {
        coreIdea: 'সঠিক উত্তর (খ) জুল (J)।',
        explanation: 'কাজ ও শক্তির আন্তর্জাতিক একক হলো জুল। বলের একক নিউটন, ক্ষমতার একক ওয়াট এবং চাপের একক প্যাসকেল।',
        bulletPoints: ['$1\\text{ J} = 1\\text{ N}\\cdot\\text{m}$'],
      },
    },
    {
      id: 'sample-mcq-2',
      number: 2,
      difficulty: 'মধ্যমান',
      topicTag: 'গতিশক্তি',
      question: 'কোনো বস্তুর বেগ দ্বিগুণ করলে এর গতিশক্তি কতগুণ হবে?',
      options: [
        { label: 'ক', text: '২ গুণ' },
        { label: 'খ', text: '৩ গুণ' },
        { label: 'গ', text: '৪ গুণ' },
        { label: 'ঘ', text: 'অর্ধেক' },
      ],
      correctLabel: 'গ',
      handNote: {
        coreIdea: 'সঠিক উত্তর (গ) ৪ গুণ।',
        explanation: 'গতিশক্তি $E_k = \\frac{1}{2}mv^2$, অর্থাৎ $E_k \\propto v^2$। বেগ $v$ কে $2v$ করলে $(2)^2 = 4$ গুণ বৃদ্ধি পায়।',
        bulletPoints: ['বেগ ২ গুণ $\\rightarrow$ গতিশক্তি ৪ গুণ', 'বেগ ৩ গুণ $\\rightarrow$ গতিশক্তি ৯ গুণ'],
      },
    },
    {
      id: 'sample-mcq-3',
      number: 3,
      difficulty: 'কঠিন',
      topicTag: 'আলোর প্রতিফলন',
      question: 'পাশের চিত্রে একটি সমতল দর্পণে আপতিত রশ্মি দর্পণ তলের সাথে $30^\\circ$ কোণ উৎপন্ন করলে প্রতিফলন কোণ কত হবে?',
      diagramCaption: 'চিত্র ৪: সমতল দর্পণে আলোর প্রতিফলন',
      svgDiagram: `<svg viewBox="0 0 360 160" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="360" height="160" fill="#ffffff"/>
  <line x1="40" y1="130" x2="320" y2="130" stroke="#0f172a" stroke-width="2.5"/>
  <line x1="180" y1="30" x2="180" y2="130" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>
  <line x1="80" y1="70" x2="180" y2="130" stroke="#0284c7" stroke-width="2"/>
  <line x1="180" y1="130" x2="280" y2="70" stroke="#059669" stroke-width="2"/>
  <text x="108" y="122" font-size="12" font-weight="600" fill="#0f172a">30°</text>
  <text x="186" y="42" font-size="11" fill="#475569">অভিলম্ব</text>
</svg>`,
      options: [
        { label: 'ক', text: '$30^\\circ$' },
        { label: 'খ', text: '$45^\\circ$' },
        { label: 'গ', text: '$60^\\circ$' },
        { label: 'ঘ', text: '$90^\\circ$' },
      ],
      correctLabel: 'গ',
      handNote: {
        coreIdea: 'সঠিক উত্তর (গ) $60^\\circ$।',
        explanation: 'সাবধান! এখানে $30^\\circ$ হলো দর্পণ তলের সাথে কোণ, আপতন কোণ নয়। আপতন কোণ মাপা হয় অভিলম্বের সাথে। তাই আপতন কোণ $i = 90^\\circ - 30^\\circ = 60^\\circ$। আর প্রতিফলন কোণ $r = i = 60^\\circ$।',
        bulletPoints: ['আপতন কোণ সবসময় অভিলম্বের সাথে মাপতে হয়', '$i = 90^\\circ - 30^\\circ = 60^\\circ$'],
        memoryTip: 'ফাঁদ এড়াতে লক্ষ্য করো: কোণটি দর্পণের সাথে নাকি অভিলম্বের সাথে দেওয়া!',
      },
    },
    {
      id: 'sample-mcq-4',
      number: 4,
      difficulty: 'কঠিন',
      topicTag: 'দর্পণের ব্যবহার',
      question: 'গাড়ির পেছনের দৃশ্য দেখার জন্য (রিয়ার ভিউ মিরর) কোন দর্পণ ব্যবহৃত হয়?',
      options: [
        { label: 'ক', text: 'সমতল দর্পণ' },
        { label: 'খ', text: 'অবতল দর্পণ' },
        { label: 'গ', text: 'উত্তল দর্পণ' },
        { label: 'ঘ', text: 'দ্বি-অবতল লেন্স' },
      ],
      correctLabel: 'গ',
      handNote: {
        coreIdea: 'সঠিক উত্তর (গ) উত্তল দর্পণ।',
        explanation: 'উত্তল দর্পণ সর্বদা সোজা ও ছোট প্রতিবিম্ব তৈরি করে এবং অনেক বড় এলাকা জুড়ে দৃশ্য দেখাতে পারে। তাই গাড়ির সাইড/রিয়ার ভিউ মিররে উত্তল দর্পণ ব্যবহৃত হয়।',
        bulletPoints: ['উত্তল দর্পণ = সোজা + ছোট বিম্ব + প্রশস্ত দৃষ্টিক্ষেত্র'],
      },
    },
    {
      id: 'sample-mcq-5',
      number: 5,
      difficulty: 'কঠিন',
      topicTag: 'তড়িৎ ক্ষমতা',
      question: 'একটি $100\\text{ W}$ বাল্ব প্রতিদিন $5\\text{ ঘণ্টা}$ জ্বললে ৩০ দিনে কত ইউনিট বিদ্যুৎ খরচ হবে?',
      options: [
        { label: 'ক', text: '১৫ ইউনিট' },
        { label: 'খ', text: '৩০ ইউনিট' },
        { label: 'গ', text: '৫ ইউনিট' },
        { label: 'ঘ', text: '১৫০ ইউনিট' },
      ],
      correctLabel: 'ক',
      handNote: {
        coreIdea: 'সঠিক উত্তর (ক) ১৫ ইউনিট।',
        explanation: 'ব্যয়িত শক্তি (ইউনিট বা kWh) $= \\frac{P \\times t}{1000} = \\frac{100 \\times (5 \\times 30)}{1000} = \\frac{15000}{1000} = 15\\text{ ইউনিট}$।',
        bulletPoints: ['১ ইউনিট = ১ কিলোওয়াট-ঘণ্টা ($1\\text{ kWh}$)', 'সূত্র: $\\text{ইউনিট} = \\frac{\\text{ওয়াট} \\times \\text{মোট ঘণ্টা}}{1000}$'],
      },
    },
  ],
  englishItems: [],
};
