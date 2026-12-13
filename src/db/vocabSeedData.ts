export interface VocabSeedWordDef {
  slug: string;
  word: string;
  partOfSpeech: 'verb' | 'adjective' | 'noun' | 'adverb';
  definitionEn: string;
  translations: {
    ar: string;
    es: string;
    it: string;
    hi: string;
    fr: string;
    de: string;
    tr: string;
    pt: string;
  };
  exampleSentence: string;
  sentenceCompletionPrompt: string;
  contextPassage: string;
  contextQuestionPrompt: string;
  synonyms: string[];
  antonyms: string[];
  wordRoot: string;
  difficulty: 'foundation' | 'core' | 'advanced';
}

export const VOCAB_SEED_WORDS: VocabSeedWordDef[] = [
  // Batch 1 (Words 1-10)
  {
    slug: 'mitigate',
    word: 'mitigate',
    partOfSpeech: 'verb',
    definitionEn: 'to make something less severe, harmful, or painful',
    translations: {
      ar: 'يخفف من حدة / يقلل الضرر',
      es: 'mitigar / aliviar',
      it: 'mitigare / attenuare',
      hi: 'कम करना / शांत करना',
      fr: 'atténuer / mitiger',
      de: 'mildern / abschwächen',
      tr: 'hafifletmek / azaltmak',
      pt: 'mitigar / amenizar',
    },
    exampleSentence:
      'Coastal wetlands help mitigate the impact of seasonal storms by absorbing excess floodwater before it reaches nearby towns.',
    sentenceCompletionPrompt:
      'To ______ the financial strain on first-generation applicants, the university expanded its need-based grant program.',
    contextPassage:
      'Although engineers could not eliminate earthquake risk entirely, installing flexible steel dampers significantly mitigated structural damage during minor tremors.',
    contextQuestionPrompt:
      'As used in the passage, what does "mitigated" most nearly mean?',
    synonyms: ['alleviate', 'lessen', 'moderate'],
    antonyms: ['aggravate', 'intensify', 'worsen'],
    wordRoot: 'Latin mitigare (from mitis "mild, gentle" + agere "to make")',
    difficulty: 'foundation',
  },
  {
    slug: 'corroborate',
    word: 'corroborate',
    partOfSpeech: 'verb',
    definitionEn: 'to confirm or give independent support to a statement, theory, or finding',
    translations: {
      ar: 'يؤكد / يدعم بالأدلة',
      es: 'corroborar / confirmar',
      it: 'corroborare / confermare',
      hi: 'पुष्टि करना / समर्थन करना',
      fr: 'corroborer / confirmer',
      de: 'bestätigen / untermauern',
      tr: 'doğrulamak / desteklemek',
      pt: 'corroborar / confirmar',
    },
    exampleSentence:
      'Tree-ring data from ancient pines corroborated the historians’ claim that a prolonged drought struck the region in the thirteenth century.',
    sentenceCompletionPrompt:
      'Several independent satellite measurements were needed to ______ the researcher’s surprising conclusion about glacial melt.',
    contextPassage:
      'In his field notes, Dr. Vance proposed that the settlement had traded with coastal ports; later excavations uncovering Mediterranean pottery helped corroborate his hypothesis.',
    contextQuestionPrompt:
      'In this context, "corroborate" most nearly means which of the following?',
    synonyms: ['substantiate', 'verify', 'confirm'],
    antonyms: ['contradict', 'refute', 'disprove'],
    wordRoot: 'Latin corroborare (com- "together" + robur "strength")',
    difficulty: 'core',
  },
  {
    slug: 'ephemeral',
    word: 'ephemeral',
    partOfSpeech: 'adjective',
    definitionEn: 'lasting for only a very brief period of time',
    translations: {
      ar: 'عابر / قصير الأمد / زائل',
      es: 'efímero / pasajero',
      it: 'effimero / fugace',
      hi: 'क्षणिक / अल्पकालिक',
      fr: 'éphémère / passager',
      de: 'vergänglich / kurzlebig',
      tr: 'geçici / kısa ömürlü',
      pt: 'efêmero / passageiro',
    },
    exampleSentence:
      'Desert wildflowers are famously ephemeral, blooming brilliantly for just a few days after rare spring rains.',
    sentenceCompletionPrompt:
      'Unlike enduring architectural monuments, the ice sculptures displayed at the winter festival were intentionally ______.',
    contextPassage:
      'Critics argued that viral social media trends yield ephemeral attention rather than lasting civic engagement.',
    contextQuestionPrompt:
      'As used in the sentence, "ephemeral" most nearly means what?',
    synonyms: ['transient', 'fleeting', 'short-lived'],
    antonyms: ['enduring', 'permanent', 'perpetual'],
    wordRoot: 'Greek ephemeros (epi "for" + hemera "day")',
    difficulty: 'core',
  },
  {
    slug: 'ubiquitous',
    word: 'ubiquitous',
    partOfSpeech: 'adjective',
    definitionEn: 'seeming to be present everywhere at the same time; widespread',
    translations: {
      ar: 'منتشر في كل مكان / سائد',
      es: 'ubicuo / omnipresente',
      it: 'onnipresente / diffuso ovunque',
      hi: 'सर्वव्यापी / हर जगह मौजूद',
      fr: 'omniprésent / universel',
      de: 'allgegenwärtig',
      tr: 'her yerde bulunan / yaygın',
      pt: 'onipresente / ubíquo',
    },
    exampleSentence:
      'Microplastics have become so ubiquitous in marine ecosystems that scientists detect them even in deep-ocean trenches.',
    sentenceCompletionPrompt:
      'Once considered a luxury for executives, wireless laptops have become ______ across modern university lecture halls.',
    contextPassage:
      'By the late nineteenth century, cast-iron storefronts were ubiquitous along American main streets, shaping the visual identity of growing towns.',
    contextQuestionPrompt:
      'What does "ubiquitous" most nearly convey in this passage?',
    synonyms: ['omnipresent', 'pervasive', 'widespread'],
    antonyms: ['scarce', 'rare', 'uncommon'],
    wordRoot: 'Latin ubique ("everywhere")',
    difficulty: 'foundation',
  },
  {
    slug: 'ambiguous',
    word: 'ambiguous',
    partOfSpeech: 'adjective',
    definitionEn: 'open to more than one interpretation; unclear or inexact in meaning',
    translations: {
      ar: 'غامض / يحتمل أكثر من معنى',
      es: 'ambiguo / impreciso',
      it: 'ambiguo / equivoco',
      hi: 'अस्पष्ट / दोहरे अर्थ वाला',
      fr: 'ambigu / équivoque',
      de: 'mehrdeutig / unklar',
      tr: 'belirsiz / muğlak',
      pt: 'ambíguo / impreciso',
    },
    exampleSentence:
      'The treaty’s ambiguous phrasing allowed both nations to claim victory without resolving the underlying border dispute.',
    sentenceCompletionPrompt:
      'Because the survey prompt was ______, respondents interpreted the question in two completely opposite ways.',
    contextPassage:
      'Unlike technical manuals that demand precision, lyrical poetry often embraces ambiguous imagery to invite multiple readings.',
    contextQuestionPrompt:
      'In the passage, "ambiguous" most nearly means what?',
    synonyms: ['vague', 'equivocal', 'unclear'],
    antonyms: ['explicit', 'unambiguous', 'precise'],
    wordRoot: 'Latin ambiguus (ambi- "both ways" + agere "to drive")',
    difficulty: 'foundation',
  },
  {
    slug: 'pragmatic',
    word: 'pragmatic',
    partOfSpeech: 'adjective',
    definitionEn: 'dealing with problems sensibly and realistically based on practical considerations rather than abstract theory',
    translations: {
      ar: 'عملي / واقعي',
      es: 'pragmático / práctico',
      it: 'pragmatico / pratico',
      hi: 'व्यावहारिक / यथार्थवादी',
      fr: 'pragmatique / réaliste',
      de: 'pragmatisch / sachbezogen',
      tr: 'pragmatik / uygulamacı',
      pt: 'pragmático / prático',
    },
    exampleSentence:
      'Facing a tight municipal budget, the mayor adopted a pragmatic plan that repaired existing bridges before funding new highways.',
    sentenceCompletionPrompt:
      'Rather than pursuing an idealistic overhaul that lacked votes, the committee favored a ______ compromise.',
    contextPassage:
      'While her early essays were purely theoretical, her later work took a pragmatic turn focused on measurable classroom outcomes.',
    contextQuestionPrompt:
      'As used here, what does "pragmatic" most nearly mean?',
    synonyms: ['practical', 'realistic', 'sensible'],
    antonyms: ['idealistic', 'impractical', 'utopian'],
    wordRoot: 'Greek pragma ("deed, affair", from prattein "to do")',
    difficulty: 'core',
  },
  {
    slug: 'bolster',
    word: 'bolster',
    partOfSpeech: 'verb',
    definitionEn: 'to support, strengthen, or reinforce an argument, institution, or confidence',
    translations: {
      ar: 'يعزز / يقوي / يدعم',
      es: 'reforzar / fortalecer',
      it: 'rafforzare / sostenere',
      hi: 'मजबूत करना / सहारा देना',
      fr: 'renforcer / consolider',
      de: 'stärken / untermauern',
      tr: 'desteklemek / güçlendirmek',
      pt: 'reforçar / fortalecer',
    },
    exampleSentence:
      'New archaeological discoveries helped bolster the theory that early mariners navigated open ocean routes.',
    sentenceCompletionPrompt:
      'To ______ their case for expanding public transit, urban planners presented ridership statistics from peer cities.',
    contextPassage:
      'Consistent laboratory trials across three continents bolstered confidence in the vaccine’s long-term stability.',
    contextQuestionPrompt:
      'In this context, "bolstered" most nearly means what?',
    synonyms: ['reinforce', 'strengthen', 'buttress'],
    antonyms: ['undermine', 'weaken', 'erode'],
    wordRoot: 'Old English bolster ("cushion, support")',
    difficulty: 'foundation',
  },
  {
    slug: 'undermine',
    word: 'undermine',
    partOfSpeech: 'verb',
    definitionEn: 'to gradually weaken or damage the effectiveness, authority, or foundation of something',
    translations: {
      ar: 'يقوض / يضعف تدريجياً',
      es: 'socavar / debilitar',
      it: 'minare / indebolire',
      hi: 'कमजोर करना / खोखला करना',
      fr: 'saper / affaiblir',
      de: 'untergraben / schwächen',
      tr: 'baltalamak / zayıflatmak',
      pt: 'minar / enfraquecer',
    },
    exampleSentence:
      'Inconsistent enforcement can quickly undermine public trust in environmental regulations.',
    sentenceCompletionPrompt:
      'Flawed sampling methods would ______ the credibility of the entire longitudinal study.',
    contextPassage:
      'Even a small discrepancy in archival timestamps can undermine a historian’s broader chronological argument.',
    contextQuestionPrompt:
      'As used in the passage, "undermine" most nearly means what?',
    synonyms: ['weaken', 'subvert', 'compromise'],
    antonyms: ['strengthen', 'bolster', 'uphold'],
    wordRoot: 'English under + mine ("dig beneath a foundation")',
    difficulty: 'foundation',
  },
  {
    slug: 'disparity',
    word: 'disparity',
    partOfSpeech: 'noun',
    definitionEn: 'a noticeable and often unfair difference or inequality between two things',
    translations: {
      ar: 'تفاوت / تباين / عدم مساواة',
      es: 'disparidad / desigualdad',
      it: 'disparità / disuguaglianza',
      hi: 'असमानता / विषमता',
      fr: 'disparité / écart',
      de: 'Ungleichheit / Diskrepanz',
      tr: 'eşitsizlik / farklılık',
      pt: 'disparidade / desigualdade',
    },
    exampleSentence:
      'The report highlighted a growing disparity in broadband speeds between dense urban neighborhoods and rural towns.',
    sentenceCompletionPrompt:
      'Economists analyzed the stark ______ between regional housing prices and local wage growth.',
    contextPassage:
      'Though both laboratories tested identical soil samples, a striking disparity emerged in their reported trace-mineral levels.',
    contextQuestionPrompt:
      'In this sentence, "disparity" most nearly refers to what?',
    synonyms: ['inequality', 'gap', 'imbalance'],
    antonyms: ['parity', 'equality', 'uniformity'],
    wordRoot: 'Latin disparitas (dis- "apart" + par "equal")',
    difficulty: 'core',
  },
  {
    slug: 'scrutinize',
    word: 'scrutinize',
    partOfSpeech: 'verb',
    definitionEn: 'to examine or inspect closely and thoroughly',
    translations: {
      ar: 'يفحص بدقة / يمحص',
      es: 'escrutar / examinar minuciosamente',
      it: 'esaminare attentamente / scrutare',
      hi: 'बारीकी से जांचना / सूक्ष्म परीक्षण करना',
      fr: 'examiner attentivement / scruter',
      de: 'genau prüfen / unter die Lupe nehmen',
      tr: 'dikkatle incelemek / irdelemek',
      pt: 'escrutinar / examinar minuciosamente',
    },
    exampleSentence:
      'Peer reviewers scrutinize every statistical table before a medical study is accepted for publication.',
    sentenceCompletionPrompt:
      'Auditors were hired to ______ five years of municipal procurement contracts for billing errors.',
    contextPassage:
      'Art conservators use infrared imaging to scrutinize faint brushstrokes hidden beneath a painting’s outer varnish.',
    contextQuestionPrompt:
      'As used here, "scrutinize" most nearly means what?',
    synonyms: ['inspect', 'examine', 'audit'],
    antonyms: ['glance', 'overlook', 'ignore'],
    wordRoot: 'Latin scrutinium ("a careful search", from scrutari)',
    difficulty: 'foundation',
  },

  // Batch 2 (Words 11-20)
  {
    slug: 'exacerbate',
    word: 'exacerbate',
    partOfSpeech: 'verb',
    definitionEn: 'to make an existing problem, bad situation, or negative feeling worse',
    translations: {
      ar: 'يفاقم / يزيد سوءاً',
      es: 'exacerbar / empeorar',
      it: 'esacerbare / aggravare',
      hi: 'बदतर बनाना / बढ़ाना',
      fr: 'exacerber / aggraver',
      de: 'verschlimmern / verschärfen',
      tr: 'kötüleştirmek / şiddetlendirmek',
      pt: 'exacerbar / agravar',
    },
    exampleSentence:
      'Paving over permeable soil can exacerbate urban flooding during intense summer downpours.',
    sentenceCompletionPrompt:
      'Closing two commuter rail lines simultaneously would only ______ morning highway congestion.',
    contextPassage:
      'Biologists warned that introducing a non-native predator could exacerbate the decline of island songbirds.',
    contextQuestionPrompt:
      'In this context, "exacerbate" most nearly means what?',
    synonyms: ['aggravate', 'worsen', 'intensify'],
    antonyms: ['mitigate', 'alleviate', 'ease'],
    wordRoot: 'Latin exacerbare (ex- "thoroughly" + acerbus "bitter, harsh")',
    difficulty: 'core',
  },
  {
    slug: 'unprecedented',
    word: 'unprecedented',
    partOfSpeech: 'adjective',
    definitionEn: 'never having happened, existed, or been known before',
    translations: {
      ar: 'غير مسبوق',
      es: 'sin precedentes',
      it: 'senza precedenti',
      hi: 'अभूतपूर्व / बेमिसाल',
      fr: 'sans précédent / inédit',
      de: 'beispiellos / noch nie dagewesen',
      tr: 'emsalsiz / eşi görülmemiş',
      pt: 'sem precedentes / inédito',
    },
    exampleSentence:
      'Astronomers celebrated the telescope’s unprecedented clarity, which revealed galaxies formed shortly after the Big Bang.',
    sentenceCompletionPrompt:
      'The museum attracted an ______ number of visitors—more than triple any previous season.',
    contextPassage:
      'Historians described the 1920s expansion of household electricity as an unprecedented shift in daily domestic life.',
    contextQuestionPrompt:
      'What does "unprecedented" most nearly mean in this passage?',
    synonyms: ['unparalleled', 'novel', 'extraordinary'],
    antonyms: ['customary', 'routine', 'conventional'],
    wordRoot: 'Latin un- ("not") + praecedere ("to go before")',
    difficulty: 'foundation',
  },
  {
    slug: 'empirical',
    word: 'empirical',
    partOfSpeech: 'adjective',
    definitionEn: 'based on direct observation, experiment, or measurable data rather than pure theory or guesswork',
    translations: {
      ar: 'تجريبي / قائم على الملاحظة والتجربة',
      es: 'empírico / experimental',
      it: 'empirico / sperimentale',
      hi: 'प्रयोगसिद्ध / अनुभवजन्य',
      fr: 'empirique / expérimental',
      de: 'empirisch / erfahrungsgemäß',
      tr: 'deneysel / ampirik',
      pt: 'empírico / experimental',
    },
    exampleSentence:
      'While the hypothesis sounded elegant on paper, scientists required empirical measurements from controlled field plots.',
    sentenceCompletionPrompt:
      'Medical guidelines must rest on ______ evidence gathered from carefully monitored clinical trials.',
    contextPassage:
      'Rather than relying on folklore about crop yields, the agronomist compiled empirical harvest logs across twelve seasons.',
    contextQuestionPrompt:
      'As used here, "empirical" most nearly means what?',
    synonyms: ['observational', 'experimental', 'data-driven'],
    antonyms: ['theoretical', 'speculative', 'hypothetical'],
    wordRoot: 'Greek empeirikos ("experienced", from empeiria "experience")',
    difficulty: 'core',
  },
  {
    slug: 'plausible',
    word: 'plausible',
    partOfSpeech: 'adjective',
    definitionEn: 'seeming reasonable, believable, or likely to be true',
    translations: {
      ar: 'معقول / مقبول عقلاً / محتمل',
      es: 'plausible / creíble',
      it: 'plausibile / credibile',
      hi: 'विश्वसनीय / संभाव्य',
      fr: 'plausible / crédible',
      de: 'plausibel / glaubwürdig',
      tr: 'makul / akla yatkın',
      pt: 'plausível / credível',
    },
    exampleSentence:
      'Her explanation for the sudden drop in estuary salinity was entirely plausible given the week of heavy mountain snowmelt.',
    sentenceCompletionPrompt:
      'Detectives dismissed the suspect’s alibi because it lacked a ______ timeline connecting the two cities.',
    contextPassage:
      'Although the meteorite-impact theory initially faced skepticism, iridium deposits in clay strata offered a plausible mechanism.',
    contextQuestionPrompt:
      'In this context, "plausible" most nearly means what?',
    synonyms: ['credible', 'believable', 'tenable'],
    antonyms: ['implausible', 'far-fetched', 'dubious'],
    wordRoot: 'Latin plausibilis ("deserving applause, acceptable")',
    difficulty: 'foundation',
  },
  {
    slug: 'tentative',
    word: 'tentative',
    partOfSpeech: 'adjective',
    definitionEn: 'not fully worked out, finalized, or certain; provisional',
    translations: {
      ar: 'مؤقت / مبدئي / غير نهائي',
      es: 'tentativo / provisional',
      it: 'provvisorio / incerto',
      hi: 'अस्थायी / प्रारंभिक / अनिश्चित',
      fr: 'provisoire / hésitant',
      de: 'vorläufig / zaghaft',
      tr: 'geçici / kesin olmayan',
      pt: 'provisório / tentativo',
    },
    exampleSentence:
      'The research team released a tentative schedule for the deep-sea dive while awaiting calm weather.',
    sentenceCompletionPrompt:
      'Because only half of the fossil skeleton had been excavated, paleontologists offered a ______ classification.',
    contextPassage:
      'Early measurements suggested a tentative link between sleep timing and memory consolidation, though larger samples were needed.',
    contextQuestionPrompt:
      'As used in the passage, "tentative" most nearly means what?',
    synonyms: ['provisional', 'preliminary', 'uncertain'],
    antonyms: ['definitive', 'conclusive', 'final'],
    wordRoot: 'Latin tentare ("to try, test, feel")',
    difficulty: 'core',
  },
  {
    slug: 'proliferate',
    word: 'proliferate',
    partOfSpeech: 'verb',
    definitionEn: 'to increase rapidly in numbers, quantity, or distribution; to multiply swiftly',
    translations: {
      ar: 'يتكاثر / ينتشر بسرعة',
      es: 'proliferar / multiplicarse',
      it: 'proliferare / moltiplicarsi',
      hi: 'तेजी से बढ़ना / फैलना',
      fr: 'proliférer / se multiplier',
      de: 'sich stark vermehren / wuchern',
      tr: 'hızla çoğalmak / yayılmak',
      pt: 'proliferar / multiplicar-se',
    },
    exampleSentence:
      'Community solar gardens began to proliferate across the state once local utility regulations were simplified.',
    sentenceCompletionPrompt:
      'After the printing press lowered publishing costs, independent pamphlets began to ______ throughout European cities.',
    contextPassage:
      'Warm surface waters caused coastal algae blooms to proliferate, temporarily shading underwater seagrass beds.',
    contextQuestionPrompt:
      'What does "proliferate" most nearly mean in this context?',
    synonyms: ['multiply', 'expand', 'burgeon'],
    antonyms: ['dwindle', 'decline', 'shrink'],
    wordRoot: 'Latin proles ("offspring") + ferre ("to bear")',
    difficulty: 'advanced',
  },
  {
    slug: 'reconcile',
    word: 'reconcile',
    partOfSpeech: 'verb',
    definitionEn: 'to make two seemingly conflicting ideas, accounts, or groups compatible and harmonious',
    translations: {
      ar: 'يوفق بين / يصالح / يوائم',
      es: 'conciliar / reconciliar',
      it: 'conciliare / riconciliare',
      hi: 'सामंजस्य बिठाना / सुलह करना',
      fr: 'concilier / réconcilier',
      de: 'in Einklang bringen / versöhnen',
      tr: 'uzlaştırmak / bağdaştırmak',
      pt: 'conciliar / reconciliar',
    },
    exampleSentence:
      'Physicists have worked for decades to reconcile quantum mechanics with Einstein’s theory of general relativity.',
    sentenceCompletionPrompt:
      'Accountants spent Friday afternoon trying to ______ the bank statement with the internal ledger.',
    contextPassage:
      'Historians struggled to reconcile eyewitness praise for the governor with private letters revealing widespread discontent.',
    contextQuestionPrompt:
      'As used here, "reconcile" most nearly means what?',
    synonyms: ['harmonize', 'resolve', 'align'],
    antonyms: ['alienate', 'estrange', 'polarize'],
    wordRoot: 'Latin reconciliare (re- "again" + conciliare "bring together")',
    difficulty: 'core',
  },
  {
    slug: 'skeptic',
    word: 'skeptic',
    partOfSpeech: 'noun',
    definitionEn: 'a person inclined to question or doubt accepted claims until strong evidence is shown',
    translations: {
      ar: 'متشكك / ناقد يطلب الدليل',
      es: 'escéptico',
      it: 'scettico',
      hi: 'संदेहवादी / संशयी',
      fr: 'sceptique',
      de: 'Skeptiker / Zweifler',
      tr: 'şüpheci / kuşkucu',
      pt: 'cético',
    },
    exampleSentence:
      'Even the sharpest skeptic on the panel conceded that the prototype performed well under extreme heat.',
    sentenceCompletionPrompt:
      'As a lifelong ______, Maya checked every citation in the article before sharing it with her seminar.',
    contextPassage:
      'Early critics dismissed wireless telegraphy as a novelty, yet even the boldest skeptic marveled when the first transatlantic signal arrived.',
    contextQuestionPrompt:
      'In this context, a "skeptic" is best described as someone who does what?',
    synonyms: ['doubter', 'questioner', 'cynic'],
    antonyms: ['believer', 'adherent', 'proponent'],
    wordRoot: 'Greek skeptikos ("thoughtful, inquiring", from skepsis "inquiry")',
    difficulty: 'foundation',
  },
  {
    slug: 'advocate',
    word: 'advocate',
    partOfSpeech: 'verb',
    definitionEn: 'to publicly recommend, argue in favor of, or support a policy, cause, or idea',
    translations: {
      ar: 'يناصر / يؤيد / يدعو إلى',
      es: 'abogar por / defender',
      it: 'sostenere / promuovere',
      hi: 'समर्थन करना / पक्ष लेना',
      fr: 'plaider pour / défendre',
      de: 'befürworten / eintreten für',
      tr: 'savunmak / desteklemek',
      pt: 'defender / advogar por',
    },
    exampleSentence:
      'Urban ecologists advocate planting native street trees to cool dense city blocks naturally.',
    sentenceCompletionPrompt:
      'Several pediatricians testified before the board to ______ later high-school start times.',
    contextPassage:
      'Throughout her career, architect Lin Maya did not merely design clinics; she advocated building codes that prioritized natural daylight.',
    contextQuestionPrompt:
      'As used here, "advocated" most nearly means what?',
    synonyms: ['champion', 'promote', 'endorse'],
    antonyms: ['oppose', 'condemn', 'discourage'],
    wordRoot: 'Latin advocare (ad- "to" + vocare "to call")',
    difficulty: 'foundation',
  },
  {
    slug: 'subtle',
    word: 'subtle',
    partOfSpeech: 'adjective',
    definitionEn: 'so delicate, understated, or precise as to be difficult to notice or analyze immediately',
    translations: {
      ar: 'دقيق / خفي / لطيف الملاحظة',
      es: 'sutil / delicado',
      it: 'sottile / delicato',
      hi: 'सूक्ष्म / बारीक',
      fr: 'subtil / nuancé',
      de: 'subtil / fein',
      tr: 'ince / fark edilmesi güç',
      pt: 'sutil / delicado',
    },
    exampleSentence:
      'Botanists noticed a subtle shift in leaf pigment two weeks before frost arrived.',
    sentenceCompletionPrompt:
      'A ______ change in word order completely altered the tone of the narrator’s farewell.',
    contextPassage:
      'To casual listeners, the two recordings sounded identical, but trained acousticians detected subtle differences in resonance.',
    contextQuestionPrompt:
      'In this passage, "subtle" most nearly means what?',
    synonyms: ['nuanced', 'delicate', 'understated'],
    antonyms: ['blatant', 'obvious', 'overt'],
    wordRoot: 'Latin subtilis ("finely woven", from sub- + tela "web")',
    difficulty: 'foundation',
  },

  // Batch 3 (Words 21-30)
  {
    slug: 'catalyst',
    word: 'catalyst',
    partOfSpeech: 'noun',
    definitionEn: 'a person, event, or substance that precipitates rapid change or action',
    translations: {
      ar: 'محفز / عامل مسرع للتغيير',
      es: 'catalizador / impulsor',
      it: 'catalizzatore / stimolo',
      hi: 'उत्प्रेरक / बदलाव लाने वाला कारक',
      fr: 'catalyseur / déclencheur',
      de: 'Katalysator / Auslöser',
      tr: 'katalizör / hızlandırıcı etken',
      pt: 'catalisador / impulsionador',
    },
    exampleSentence:
      'The completion of the regional railway acted as a catalyst for manufacturing investment across small towns.',
    sentenceCompletionPrompt:
      'Neighborhood protests over air quality served as the ______ for stricter emissions monitoring.',
    contextPassage:
      'Curators noted that the 1913 exhibition served as a catalyst that introduced modernist painting to a broader public.',
    contextQuestionPrompt:
      'As used in the passage, "catalyst" most nearly means what?',
    synonyms: ['spark', 'impetus', 'stimulus'],
    antonyms: ['deterrent', 'hindrance', 'obstacle'],
    wordRoot: 'Greek katalysis ("dissolution", from kata- + lyein "loosen")',
    difficulty: 'core',
  },
  {
    slug: 'resilient',
    word: 'resilient',
    partOfSpeech: 'adjective',
    definitionEn: 'able to recover quickly from hardship, damage, or sudden disruption',
    translations: {
      ar: 'مرن / قادر على التعافي والصمود',
      es: 'resiliente / resistente',
      it: 'resiliente / resistente',
      hi: 'लचीला / शीघ्र उबरने वाला',
      fr: 'résilient / résistant',
      de: 'widerstandsfähig / belastbar',
      tr: 'dayanıklı / çabuk toparlanan',
      pt: 'resiliente / resistente',
    },
    exampleSentence:
      'Diverse forest ecosystems are generally more resilient to insect outbreaks than single-species plantations.',
    sentenceCompletionPrompt:
      'Thanks to backup microgrids, the hospital’s power supply proved ______ throughout the severe ice storm.',
    contextPassage:
      'Marine biologists observed that coral reefs near cooler currents were unexpectedly resilient after regional warming events.',
    contextQuestionPrompt:
      'What does "resilient" most nearly mean in this passage?',
    synonyms: ['adaptable', 'hardy', 'buoyant'],
    antonyms: ['fragile', 'vulnerable', 'brittle'],
    wordRoot: 'Latin resilire ("to rebound, spring back")',
    difficulty: 'foundation',
  },
  {
    slug: 'arbitrary',
    word: 'arbitrary',
    partOfSpeech: 'adjective',
    definitionEn: 'based on random choice or personal whim rather than any clear reason, rule, or system',
    translations: {
      ar: 'عشوائي / تعسفي / بلا مبرر موضوعي',
      es: 'arbitrario / caprichoso',
      it: 'arbitrario / casuale',
      hi: 'मनमाना / बिना नियम का',
      fr: 'arbitraire / aléatoire',
      de: 'willkürlich / beliebig',
      tr: 'keyfi / rastgele',
      pt: 'arbitrário / aleatório',
    },
    exampleSentence:
      'Critics argued that setting the age cutoff at sixteen years and three months was an arbitrary administrative decision.',
    sentenceCompletionPrompt:
      'Without clear grading rubrics, essay scores can appear ______ rather than objective.',
    contextPassage:
      'Geological boundaries follow sediment layers, whereas many early map borders were drawn along arbitrary straight lines.',
    contextQuestionPrompt:
      'In this context, "arbitrary" most nearly means what?',
    synonyms: ['capricious', 'random', 'unfounded'],
    antonyms: ['systematic', 'reasoned', 'principled'],
    wordRoot: 'Latin arbitrarius (from arbiter "judge, decision-maker")',
    difficulty: 'core',
  },
  {
    slug: 'coherent',
    word: 'coherent',
    partOfSpeech: 'adjective',
    definitionEn: 'logical, consistent, and forming a unified, understandable whole',
    translations: {
      ar: 'مترابط / منطقي / متماسك',
      es: 'coherente / lógico',
      it: 'coerente / logico',
      hi: 'सुसंगत / तर्कपूर्ण / स्पष्ट',
      fr: 'cohérent / logique',
      de: 'kohärent / schlüssig',
      tr: 'tutarlı / mantıklı',
      pt: 'coerente / lógico',
    },
    exampleSentence:
      'Although the committee had varied viewpoints, the chair synthesized their notes into a coherent strategic plan.',
    sentenceCompletionPrompt:
      'By organizing the chapters chronologically, the biographer turned scattered letters into a ______ narrative.',
    contextPassage:
      'An effective scientific abstract must present a coherent progression from research question to empirical finding.',
    contextQuestionPrompt:
      'As used here, "coherent" most nearly means what?',
    synonyms: ['logical', 'cohesive', 'structured'],
    antonyms: ['disjointed', 'incoherent', 'muddled'],
    wordRoot: 'Latin cohaerere (co- "together" + haerere "to stick")',
    difficulty: 'foundation',
  },
  {
    slug: 'diverge',
    word: 'diverge',
    partOfSpeech: 'verb',
    definitionEn: 'to separate from another route or differ noticeably from a standard, expectation, or opinion',
    translations: {
      ar: 'يتباعد / يختلف / يتفرع',
      es: 'divergir / separarse',
      it: 'divergere / discostarsi',
      hi: 'अलग होना / भिन्न दिशा में जाना',
      fr: 'divergir / s’écarter',
      de: 'auseinandergehen / abweichen',
      tr: 'ayrılmak / farklılaşmak',
      pt: 'divergir / afastar-se',
    },
    exampleSentence:
      'After sharing similar early drafts, the two playwrights’ interpretations began to diverge sharply in the final act.',
    sentenceCompletionPrompt:
      'While the economists agreed on current inflation figures, their forecasts for next year began to ______.',
    contextPassage:
      'Genetic sequencing revealed where the island finches began to diverge from mainland populations.',
    contextQuestionPrompt:
      'In this context, "diverge" most nearly means what?',
    synonyms: ['deviate', 'differ', 'branch'],
    antonyms: ['converge', 'merge', 'coincide'],
    wordRoot: 'Latin divergere (di- "apart" + vergere "to incline")',
    difficulty: 'core',
  },
  {
    slug: 'emulate',
    word: 'emulate',
    partOfSpeech: 'verb',
    definitionEn: 'to imitate or match someone or something admired, typically out of respect or ambition',
    translations: {
      ar: 'يحاكي / يقتدي بـ',
      es: 'emular / imitar',
      it: 'emulare / imitare',
      hi: 'अनुकरण करना / बराबरी करने की कोशिश करना',
      fr: 'émuler / imiter',
      de: 'nacheifern / nachahmen',
      tr: 'örnek almak / öykünmek',
      pt: 'emular / imitar',
    },
    exampleSentence:
      'Biomimicry engineers often emulate the structure of lotus leaves to design water-repellent surfaces.',
    sentenceCompletionPrompt:
      'Seeking to ______ the efficiency of Nordic transit systems, planners studied Stockholm’s integrated ticketing.',
    contextPassage:
      'Apprentice violin makers spend years trying to emulate the acoustic resonance of seventeenth-century Cremona instruments.',
    contextQuestionPrompt:
      'As used here, "emulate" most nearly means what?',
    synonyms: ['imitate', 'mirror', 'model after'],
    antonyms: ['disregard', 'reject', 'spurn'],
    wordRoot: 'Latin aemulari ("to rival, strive to equal")',
    difficulty: 'core',
  },
  {
    slug: 'foster',
    word: 'foster',
    partOfSpeech: 'verb',
    definitionEn: 'to encourage the development, growth, or success of something positive',
    translations: {
      ar: 'يعزز نمو / يرعى / يشجع',
      es: 'fomentar / impulsar',
      it: 'favorire / promuovere',
      hi: 'बढ़ावा देना / पोषण करना',
      fr: 'favoriser / encourager',
      de: 'fördern / unterstützen',
      tr: 'teşvik etmek / geliştirmek',
      pt: 'fomentar / incentivar',
    },
    exampleSentence:
      'Open-access science journals aim to foster international collaboration among early-career researchers.',
    sentenceCompletionPrompt:
      'Shared studio spaces are designed to ______ dialogue between architects, industrial designers, and sculptors.',
    contextPassage:
      'Mentorship programs in public libraries foster curiosity by pairing students with local historians and engineers.',
    contextQuestionPrompt:
      'In this context, "foster" most nearly means what?',
    synonyms: ['nurture', 'cultivate', 'encourage'],
    antonyms: ['stifle', 'impede', 'suppress'],
    wordRoot: 'Old English fostrian ("to nourish, bring up")',
    difficulty: 'foundation',
  },
  {
    slug: 'hamper',
    word: 'hamper',
    partOfSpeech: 'verb',
    definitionEn: 'to hinder, obstruct, or slow down the movement or progress of something',
    translations: {
      ar: 'يعيق / يعرقل',
      es: 'obstaculizar / dificultar',
      it: 'ostacolare / rallentare',
      hi: 'बाधा डालना / अवरोध पैदा करना',
      fr: 'entraver / gêner',
      de: 'behindern / hemmen',
      tr: 'engellemek / aksatmak',
      pt: 'dificultar / prejudicar',
    },
    exampleSentence:
      'Dense fog and strong crosswinds continued to hamper rescue helicopters searching the mountain ridge.',
    sentenceCompletionPrompt:
      'Outdated laboratory computers can ______ the processing of high-resolution genomic datasets.',
    contextPassage:
      'While funding was ample, fragmented permitting rules hampered construction of the regional clean-water pipeline.',
    contextQuestionPrompt:
      'As used here, "hampered" most nearly means what?',
    synonyms: ['impede', 'obstruct', 'hinder'],
    antonyms: ['facilitate', 'expedite', 'assist'],
    wordRoot: 'Middle English hampren ("to restrain, shackle")',
    difficulty: 'foundation',
  },
  {
    slug: 'inherent',
    word: 'inherent',
    partOfSpeech: 'adjective',
    definitionEn: 'existing as a permanent, essential, or inseparable characteristic of something',
    translations: {
      ar: 'متأصل / جوهري / فطري',
      es: 'inherente / intrínseco',
      it: 'inerente / intrinseco',
      hi: 'अंतर्निहित / स्वाभाविक',
      fr: 'inhérent / intrinsèque',
      de: 'innewohnend / inhärent',
      tr: 'doğasında olan / ayrılmaz',
      pt: 'inerente / intrínseco',
    },
    exampleSentence:
      'Telemetry calibration helps engineers account for the noise inherent in long-distance radio transmission.',
    sentenceCompletionPrompt:
      'Navigating high-altitude passes carries ______ weather hazards regardless of the season.',
    contextPassage:
      'Every statistical sample contains an inherent margin of error that narrows only as sample size increases.',
    contextQuestionPrompt:
      'What does "inherent" most nearly mean in this passage?',
    synonyms: ['intrinsic', 'built-in', 'innate'],
    antonyms: ['extrinsic', 'incidental', 'external'],
    wordRoot: 'Latin inhaerere (in- "in" + haerere "to stick")',
    difficulty: 'core',
  },
  {
    slug: 'paradigm',
    word: 'paradigm',
    partOfSpeech: 'noun',
    definitionEn: 'a typical example, pattern, or dominant framework of thinking in a discipline',
    translations: {
      ar: 'نموذج فكري / إطار مرجعي سائد',
      es: 'paradigma / modelo',
      it: 'paradigma / modello',
      hi: 'प्रतिमान / आदर्श मॉडल',
      fr: 'paradigme / modèle',
      de: 'Paradigma / Denkmuster',
      tr: 'paradigma / örnek model',
      pt: 'paradigma / modelo',
    },
    exampleSentence:
      'Plate tectonics introduced a new paradigm in geology, explaining continents as shifting slabs rather than fixed masses.',
    sentenceCompletionPrompt:
      'Preventive community clinics represented a shift away from the hospital-centered ______ of care.',
    contextPassage:
      'Discovery of deep-sea hydrothermal vents overturned the old paradigm that all life ultimately relies on sunlight.',
    contextQuestionPrompt:
      'In this passage, "paradigm" most nearly means what?',
    synonyms: ['model', 'framework', 'archetype'],
    antonyms: ['anomaly', 'aberration', 'exception'],
    wordRoot: 'Greek paradeigma ("pattern, example", from para- + deiknynai "show")',
    difficulty: 'advanced',
  },

  // Batch 4 (Words 31-40)
  {
    slug: 'redundant',
    word: 'redundant',
    partOfSpeech: 'adjective',
    definitionEn: 'exceeding what is necessary or useful; needlessly repetitive',
    translations: {
      ar: 'زائد عن الحاجة / مكرر بلا داعٍ',
      es: 'redundante / superfluo',
      it: 'ridondante / superfluo',
      hi: 'अनावश्यक / दोहराया हुआ',
      fr: 'redondant / superflu',
      de: 'redundant / überflüssig',
      tr: 'gereksiz / tekrarlayan',
      pt: 'redundante / supérfluo',
    },
    exampleSentence:
      'The editor trimmed three redundant paragraphs so the closing argument would read with sharper clarity.',
    sentenceCompletionPrompt:
      'Writing "annual yearly report" is ______ because both adjectives express the same time frame.',
    contextPassage:
      'Unlike backup brakes—which add safety—the duplicate paperwork step was merely redundant and slowed clinic check-ins.',
    contextQuestionPrompt:
      'As used here, "redundant" most nearly means what?',
    synonyms: ['repetitive', 'superfluous', 'unnecessary'],
    antonyms: ['concise', 'essential', 'indispensable'],
    wordRoot: 'Latin redundare ("to overflow", re- + unda "wave")',
    difficulty: 'foundation',
  },
  {
    slug: 'trivial',
    word: 'trivial',
    partOfSpeech: 'adjective',
    definitionEn: 'of very little value, importance, or consequence',
    translations: {
      ar: 'تافه / طفيف / غير ذي شأن',
      es: 'trivial / insignificante',
      it: 'triviale / insignificante',
      hi: 'तुच्छ / मामूली',
      fr: 'trivial / insignifiant',
      de: 'trivial / belanglos',
      tr: 'önemsiz / sıradan',
      pt: 'trivial / insignificante',
    },
    exampleSentence:
      'What seemed like a trivial formatting glitch actually caused automated billing tables to misalign.',
    sentenceCompletionPrompt:
      'Compared with the main structural overhaul, repainting the lobby trim was a ______ expense.',
    contextPassage:
      'Critics praised the director for focusing on pivotal moral choices rather than trivial melodrama.',
    contextQuestionPrompt:
      'In this context, "trivial" most nearly means what?',
    synonyms: ['negligible', 'minor', 'inconsequential'],
    antonyms: ['significant', 'paramount', 'crucial'],
    wordRoot: 'Latin trivialis ("commonplace, found at three crossroads")',
    difficulty: 'foundation',
  },
  {
    slug: 'validate',
    word: 'validate',
    partOfSpeech: 'verb',
    definitionEn: 'to check, prove, or confirm the accuracy, soundness, or legitimacy of something',
    translations: {
      ar: 'يتحقق من صحة / يثبت / يصدق',
      es: 'validar / comprobar',
      it: 'convalidare / verificare',
      hi: 'सत्यापित करना / मान्य ठहराना',
      fr: 'valider / confirmer',
      de: 'validieren / bestätigen',
      tr: 'doğrulamak / onaylamak',
      pt: 'validar / comprovar',
    },
    exampleSentence:
      'Chemists used mass spectrometry to validate the purity of each synthesized compound.',
    sentenceCompletionPrompt:
      'Independent replication is required to ______ results announced from a single small laboratory.',
    contextPassage:
      'Field tests in northern rivers helped validate the hydrological model’s spring runoff predictions.',
    contextQuestionPrompt:
      'What does "validate" most nearly mean in this passage?',
    synonyms: ['authenticate', 'confirm', 'substantiate'],
    antonyms: ['invalidate', 'disprove', 'discredit'],
    wordRoot: 'Latin validus ("strong, effective")',
    difficulty: 'foundation',
  },
  {
    slug: 'ambivalent',
    word: 'ambivalent',
    partOfSpeech: 'adjective',
    definitionEn: 'having mixed feelings or contradictory attitudes toward someone or something simultaneously',
    translations: {
      ar: 'متناقض المشاعر / متردد',
      es: 'ambivalente / indeciso',
      it: 'ambivalente / combattuto',
      hi: 'द्विधाग्रस्त / मिले-जुले भाव वाला',
      fr: 'ambivalent / partagé',
      de: 'ambivalent / zwiespältig',
      tr: 'ikircikli / çelişkili duygular taşıyan',
      pt: 'ambivalente / dividido',
    },
    exampleSentence:
      'Residents felt ambivalent about the new highway bypass: relieved by quieter streets yet worried about lost foot traffic for shops.',
    sentenceCompletionPrompt:
      'Reviews of the novel were decidedly ______; critics admired its vivid prose while faulting its pacing.',
    contextPassage:
      'Letters from the era show farmers were ambivalent toward mechanization, valuing its speed while fearing debt.',
    contextQuestionPrompt:
      'As used in the passage, "ambivalent" most nearly means what?',
    synonyms: ['conflicted', 'mixed', 'torn'],
    antonyms: ['resolute', 'decisive', 'unequivocal'],
    wordRoot: 'Latin ambi- ("both") + valere ("to be strong")',
    difficulty: 'core',
  },
  {
    slug: 'candid',
    word: 'candid',
    partOfSpeech: 'adjective',
    definitionEn: 'truthful, direct, and straightforward in speech or expression without hiding faults',
    translations: {
      ar: 'صريح / مباشر / صادق',
      es: 'franco / sincero',
      it: 'candido / schietto',
      hi: 'स्पष्टवादी / निष्कपट',
      fr: 'franc / sincère',
      de: 'offenherzig / aufrichtig',
      tr: 'açık sözlü / samimi',
      pt: 'franco / sincero',
    },
    exampleSentence:
      'In a candid post-season interview, the coach acknowledged tactical mistakes made in the third quarter.',
    sentenceCompletionPrompt:
      'Students appreciated the mentor’s ______ feedback because it identified specific flaws constructively.',
    contextPassage:
      'Unlike polished official speeches, the diplomat’s private diaries offer a candid look at treaty negotiations.',
    contextQuestionPrompt:
      'In this context, "candid" most nearly means what?',
    synonyms: ['frank', 'forthright', 'unvarnished'],
    antonyms: ['evasive', 'guarded', 'disingenuous'],
    wordRoot: 'Latin candidus ("bright white, pure, open")',
    difficulty: 'core',
  },
  {
    slug: 'diligent',
    word: 'diligent',
    partOfSpeech: 'adjective',
    definitionEn: 'showing steady, careful, and persistent effort in work or study',
    translations: {
      ar: 'مجتهد / مثابر / دقيق في العمل',
      es: 'diligente / aplicado',
      it: 'diligente / scrupoloso',
      hi: 'परिश्रमी / लगनशील',
      fr: 'diligent / assidu',
      de: 'fleißig / sorgfältig',
      tr: 'çalışkan / özenli',
      pt: 'diligente / dedicado',
    },
    exampleSentence:
      'Through diligent archival cross-checking, the editor uncovered three previously misattributed letters.',
    sentenceCompletionPrompt:
      'Preparing a clean microscope slide requires ______ attention to sterilization and specimen thickness.',
    contextPassage:
      'Her diligent record-keeping over five summers produced one of the most complete butterfly migration charts in the county.',
    contextQuestionPrompt:
      'What does "diligent" most nearly mean here?',
    synonyms: ['industrious', 'assiduous', 'conscientious'],
    antonyms: ['negligent', 'careless', 'lax'],
    wordRoot: 'Latin diligens ("attentive, careful", from diligere "to value")',
    difficulty: 'foundation',
  },
  {
    slug: 'eloquent',
    word: 'eloquent',
    partOfSpeech: 'adjective',
    definitionEn: 'fluent, persuasive, and vividly expressive in speaking or writing',
    translations: {
      ar: 'فصيح / بليغ / مؤثر في التعبير',
      es: 'elocuente / expresivo',
      it: 'eloquente / espressivo',
      hi: 'वाक्पटु / प्रभावशाली',
      fr: 'éloquent / expressif',
      de: 'eloquent / wortgewandt',
      tr: 'belagatli / etkileyici konuşan',
      pt: 'eloquente / expressivo',
    },
    exampleSentence:
      'The conservationist delivered an eloquent defense of old-growth watersheds that moved skeptical lawmakers.',
    sentenceCompletionPrompt:
      'Though brief, the essay offered an ______ plea for preserving neighborhood oral histories.',
    contextPassage:
      'Even without theatrical gestures, the violinist’s pre-concert remarks were an eloquent meditation on memory and music.',
    contextQuestionPrompt:
      'As used here, "eloquent" most nearly means what?',
    synonyms: ['articulate', 'persuasive', 'expressive'],
    antonyms: ['inarticulate', 'halting', 'tongue-tied'],
    wordRoot: 'Latin eloquens (ex- "out" + loqui "to speak")',
    difficulty: 'foundation',
  },
  {
    slug: 'meticulous',
    word: 'meticulous',
    partOfSpeech: 'adjective',
    definitionEn: 'showing extreme care and precision regarding small details',
    translations: {
      ar: 'شديد الدقة / حريص على أدق التفاصيل',
      es: 'meticuloso / minucioso',
      it: 'meticoloso / scrupoloso',
      hi: 'अति सूक्ष्म / अत्यंत सावधान',
      fr: 'méticuleux / minutieux',
      de: 'akribisch / penibel',
      tr: 'titiz / kılı kırk yaran',
      pt: 'meticuloso / minucioso',
    },
    exampleSentence:
      'Clockmakers rely on meticulous hand-finishing because even a microscopic burr can slow gear movement.',
    sentenceCompletionPrompt:
      'Thanks to ______ cataloguing by volunteers, every nineteenth-century map in the vault was easy to locate.',
    contextPassage:
      'The restorer’s meticulous pigment matching ensured the repaired fresco blended seamlessly with surviving paint.',
    contextQuestionPrompt:
      'In this context, "meticulous" most nearly means what?',
    synonyms: ['scrupulous', 'fastidious', 'painstaking'],
    antonyms: ['sloppy', 'haphazard', 'careless'],
    wordRoot: 'Latin meticulosus ("fearful, overly careful", from metus "fear")',
    difficulty: 'core',
  },
  {
    slug: 'obstinate',
    word: 'obstinate',
    partOfSpeech: 'adjective',
    definitionEn: 'stubbornly refusing to change one’s opinion, course of action, or behavior despite persuasion',
    translations: {
      ar: 'عنيد / متمسك برأيه بإصرار',
      es: 'obstinado / terco',
      it: 'ostinato / testardo',
      hi: 'हठी / जिद्दी',
      fr: 'obstiné / têtu',
      de: 'hartnäckig / eigensinnig',
      tr: 'inatçı / direngen',
      pt: 'obstinado / teimoso',
    },
    exampleSentence:
      'Despite three failed trials, the obstinate inventor refused to revise his flawed boiler design.',
    sentenceCompletionPrompt:
      'An ______ adherence to outdated methods prevented the factory from adopting safer robotics.',
    contextPassage:
      'Although advisors presented clear demographic shifts, the committee remained obstinate in keeping the old district boundaries.',
    contextQuestionPrompt:
      'As used here, "obstinate" most nearly means what?',
    synonyms: ['stubborn', 'inflexible', 'intransigent'],
    antonyms: ['compliant', 'yielding', 'flexible'],
    wordRoot: 'Latin obstinare ("to persist resolutely", ob- + stare "stand")',
    difficulty: 'advanced',
  },
  {
    slug: 'versatile',
    word: 'versatile',
    partOfSpeech: 'adjective',
    definitionEn: 'able to adapt easily to many different functions, roles, or tasks',
    translations: {
      ar: 'متعدد الاستخدامات / مرن المهارات',
      es: 'versátil / polivalente',
      it: 'versatile / poliedrico',
      hi: 'बहुमुखी / हरफनमौला',
      fr: 'polyvalent / versatile',
      de: 'vielseitig / flexibel',
      tr: 'çok yönlü',
      pt: 'versátil / polivalente',
    },
    exampleSentence:
      'Bamboo is remarkably versatile, serving in structural scaffolding, textiles, and acoustic paneling.',
    sentenceCompletionPrompt:
      'Field biologists favor the compact spectrometer because it is ______ enough for both ocean water and mineral dust.',
    contextPassage:
      'Known primarily for portraits, the versatile artist also designed civic fountains and stage lighting.',
    contextQuestionPrompt:
      'What does "versatile" most nearly mean in this passage?',
    synonyms: ['adaptable', 'multifaceted', 'all-around'],
    antonyms: ['specialized', 'rigid', 'limited'],
    wordRoot: 'Latin versatilis ("capable of turning", from vertere "to turn")',
    difficulty: 'foundation',
  },
];
