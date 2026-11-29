# Batch 10-05: last Cross-Text myth pairs; elementary Form/Structure/Sense items rewritten at SAT level.
P = {}
WC = 'Popular-myth Cross-Text pair with absurd distractors: distractors rewritten as plausible misreadings, prompt wording fixed, explanation completed.'
W = 'Elementary-level item (one short everyday sentence, one-word hints) rewritten at Digital SAT level with an academic context, an intervening phrase or context clue, a full explanation and specific hints.'
def C(code, prompt, choices, key, body, hints):
    rwset(CUR, P, code, CUR[code]['passageText'], choices, key, body, hints, prompt=prompt, difficulty='medium', why=WC)
def F(code, passage, choices, key, body, hints, difficulty='easy'):
    rwset(CUR, P, code, passage, choices, key, body, hints, difficulty=difficulty, why=W)
Q = 'Based on the texts, how would the author of Text 2 most likely respond to the {} described in Text 1?'

C('RW-CTC-025', Q.format('belief'),
  ['By agreeing that carrots improve eyesight but noting that the benefit appears only at night',
   'By explaining that the belief is exaggerated and was promoted partly to protect a military secret',
   'By arguing that vitamin A plays no role in vision, so carrots cannot affect eyesight at all',
   'By claiming that the British government spread the belief mainly to encourage people to grow carrots'], 'B',
  'Text 2 says that eating more carrots "does not improve the eyesight of people who already get enough" vitamin A, and that the British government encouraged the belief "to hide the fact that its pilots were using new radar technology." Choice B captures both points. Choice A keeps an improvement that Text 2 denies. Choice C contradicts Text 2’s statement that vitamin A is necessary for healthy vision. Choice D gives a motive that Text 2 does not mention.',
  {'A': 'Text 2 says extra carrots do not improve the eyesight of people who already get enough vitamin A.',
   'C': 'Text 2 says vitamin A is necessary for healthy vision.',
   'D': 'Text 2 says the government promoted the belief to hide its use of radar, not to encourage gardening.'})
C('RW-CTC-026', Q.format('claim'),
  ['By arguing that Einstein struggled with mathematics until he taught himself calculus at fifteen',
   'By presenting school records that contradict the claim and suggesting how it may have arisen',
   'By suggesting that Einstein failed mathematics only after his school changed its grading scale',
   'By agreeing that Einstein received low marks but arguing that his teachers graded him unfairly'], 'B',
  'Text 2 cites school records showing that Einstein "excelled in mathematics" and suggests that the myth may come from a change in the grading scale. Choice B captures both moves. Choice A grants an early struggle that the records do not show. Choice C misreads the grading-scale detail as a cause of real failure rather than of a misunderstanding. Choice D accepts the low marks that Text 2 disputes.',
  {'A': 'Text 2 says Einstein excelled in mathematics; it describes no early struggle.',
   'C': 'Text 2 suggests the grading change made good grades look bad, not that Einstein actually failed.',
   'D': 'Text 2’s records show high achievement, not low marks.'})

AGREE_PL = lambda v: f'"{v}" is singular, but the subject is plural.'
F('RW-FSS-007',
  'The leather-bound volumes on the top shelf of the Morgan Library’s East Room, which include one of the few surviving copies of the Gutenberg Bible, ______ among the most valuable objects in the library’s collection.',
  ['is', 'are', 'was', 'has been'], 'B',
  'The subject of the main clause is "volumes," a plural noun. The words between the subject and the blank ("on the top shelf of the Morgan Library’s East Room, which include … the Gutenberg Bible") describe the volumes but do not change the subject. A plural subject needs a plural verb, so "are" (choice B) is correct. "Is," "was," and "has been" are all singular.',
  {'A': 'The subject is "volumes," which is plural; "is" is singular.', 'C': 'The subject is "volumes," which is plural; "was" is singular.', 'D': 'The subject is "volumes," which is plural; "has been" is singular.'})
F('RW-FSS-008',
  'In May 1927, the aviator Charles Lindbergh ______ the first solo nonstop flight across the Atlantic Ocean, landing near Paris after more than thirty-three hours in the air.',
  ['is completing', 'completed', 'completes', 'will complete'], 'B',
  'The phrase "In May 1927" places the action in the past, and the participle "landing" describes a completed event. The simple past tense "completed" (choice B) is correct. Choices A and C use present-tense forms, and choice D uses the future tense, none of which fits an event in 1927.',
  {'A': 'The present progressive describes an action happening now, but the flight took place in 1927.', 'C': 'The present tense does not fit an event that happened in 1927.', 'D': 'The future tense does not fit an event that happened in 1927.'})
F('RW-FSS-009',
  'The violinist, along with the other three members of her string quartet, ______ for several hours each morning before the ensemble’s evening concerts at the festival.',
  ['practice', 'practices', 'have practiced', 'are practicing'], 'B',
  'The subject is "The violinist," which is singular. The phrase "along with the other three members of her string quartet" is set off by commas and does not make the subject plural. A singular subject needs a singular verb, so "practices" (choice B) is correct. "Practice," "have practiced," and "are practicing" are plural forms.',
  {'A': 'The subject is "The violinist"; "along with …" does not make it plural, so "practice" does not agree.', 'C': '"Have practiced" is plural, but the subject, "The violinist," is singular.', 'D': '"Are practicing" is plural, but the subject, "The violinist," is singular.'})
F('RW-FSS-010',
  'When Singapore’s bird park relocated in 2023, the park moved ______ entire flock of flamingos to a new wetland exhibit, a transfer that keepers planned for more than a year.',
  ['their', 'it’s', 'its', 'there'], 'C',
  'The blank needs a possessive pronoun that refers to "the park," a singular noun: the flock belongs to the park. "Its" (choice C) is the singular possessive pronoun. "Their" is plural, "it’s" is a contraction of "it is," and "there" refers to a place.',
  {'A': '"Their" is plural, but it refers to "the park," which is singular.', 'B': '"It’s" means "it is," which does not make sense before "entire flock."', 'D': '"There" refers to a place, not to possession.'})
F('RW-FSS-011',
  'Researchers who fitted a single Arctic tern with a tiny tracking device found that the ______ annual round trip between its breeding grounds in Greenland and its wintering area near Antarctica covered roughly 71,000 kilometers.',
  ['terns’', 'terns’s', 'tern’s', 'terns'], 'C',
  'The round trip belongs to the one tern that the researchers tracked ("a single Arctic tern," "its breeding grounds"), so the blank needs a singular possessive noun: "tern’s" (choice C). "Terns’" is plural possessive, which conflicts with "a single" tern. "Terns" has no apostrophe and shows no possession, and "terns’s" is not a standard form.',
  {'A': '"Terns’" is plural possessive, but the researchers tracked a single tern.', 'B': '"Terns’s" is not a standard possessive form.', 'D': '"Terns" has no apostrophe, so it cannot show that the trip belongs to the bird.'})
F('RW-FSS-012',
  'The children who attend the summer program at the community science center ______ outdoor experiments each afternoon, measuring stream temperatures and counting the aquatic insects they find.',
  ['conduct', 'is conducting', 'has conducted', 'conducts'], 'A',
  'The subject is "The children," which is plural; "who attend the summer program at the community science center" describes them. A plural subject needs a plural verb, so "conduct" (choice A) is correct. "Is conducting," "has conducted," and "conducts" are singular forms. (The singular noun "center" is close to the blank, but it is part of the describing clause, not the subject.)',
  {'B': '"Is conducting" is singular, but the subject, "The children," is plural.', 'C': '"Has conducted" is singular, but the subject, "The children," is plural.', 'D': '"Conducts" agrees with "center," not with the true subject, "The children."'})
F('RW-FSS-013',
  'At present, the team of conservators ______ the fourteenth-century fresco one square centimeter at a time, a process the team expects to continue for at least two more years.',
  ['had restored', 'restored', 'is restoring', 'will restore'], 'C',
  'The phrase "At present" and the clause "a process the team expects to continue for at least two more years" show that the restoration is happening now and is ongoing. The present progressive "is restoring" (choice C) expresses that. "Had restored" and "restored" describe completed past actions, and "will restore" places the work entirely in the future, which conflicts with "At present."',
  {'A': '"Had restored" describes an action completed in the past, but the work is happening "at present."', 'B': '"Restored" describes a completed past action, but the work is ongoing.', 'D': '"Will restore" places the work in the future, which conflicts with "At present."'})
F('RW-FSS-014',
  'Neither of the two proposed explanations for the unusually bright radio signal ______ consistent with all of the telescope’s observations, so astronomers have begun considering a third possibility.',
  ['have been', 'is', 'were', 'are'], 'B',
  'The subject is "Neither," which is singular in standard written English; "of the two proposed explanations" describes it. A singular subject needs a singular verb, so "is" (choice B) is correct. "Have been," "were," and "are" are plural forms that agree with "explanations," not with the subject.',
  {'A': '"Have been" is plural, but the subject, "Neither," is singular.', 'C': '"Were" is plural, but the subject, "Neither," is singular.', 'D': '"Are" agrees with "explanations," but the subject is "Neither," which is singular.'})
F('RW-FSS-015',
  'Every one of the 120 seeds stored in the vault for the long-term germination experiment ______ a unique barcode, so researchers can track each seed’s viability over decades.',
  ['have', 'has', 'are having', 'were having'], 'B',
  'The subject is "Every one," which is singular; "of the 120 seeds stored in the vault …" describes it. A singular subject needs a singular verb, so "has" (choice B) is correct. "Have," "are having," and "were having" are plural forms that agree with "seeds" rather than with the subject.',
  {'A': '"Have" agrees with "seeds," but the subject is "Every one," which is singular.', 'C': '"Are having" is plural, but the subject is singular.', 'D': '"Were having" is plural and past tense, but the subject is singular and the sentence describes the present.'})
F('RW-FSS-016',
  'Next spring, the museum ______ its newly restored collection of Ottoman textiles, which has been in storage since the building’s renovation began three years ago.',
  ['has displayed', 'had displayed', 'displayed', 'will display'], 'D',
  'The phrase "Next spring" places the display in the future, so the future tense "will display" (choice D) is correct. "Has displayed," "had displayed," and "displayed" all describe actions that have already happened, which conflicts with "Next spring."',
  {'A': '"Has displayed" describes something that has already happened, but the display is "next spring."', 'B': '"Had displayed" describes a completed past action, which conflicts with "Next spring."', 'C': '"Displayed" is past tense, but the display will happen next spring.'})
F('RW-FSS-023',
  'Each winter, the colony of emperor penguins at Cape Washington in Antarctica ______ to the same stretch of sea ice to breed, even though the birds spend the rest of the year foraging across a vast area of the Ross Sea.',
  ['return', 'are returning', 'returns', 'have returned'], 'C',
  'The subject is "the colony," a singular collective noun; "of emperor penguins at Cape Washington in Antarctica" describes it. A singular subject needs a singular verb, so "returns" (choice C) is correct. "Return," "are returning," and "have returned" are plural forms that agree with "penguins" rather than with the subject.',
  {'A': '"Return" agrees with "penguins," but the subject is "the colony," which is singular.', 'B': '"Are returning" is plural, but the subject, "the colony," is singular.', 'D': '"Have returned" is plural, but the subject, "the colony," is singular.'})
F('RW-FSS-024',
  'The biotechnology company announced that ______ new research center in Lyon, France, would employ about four hundred scientists by 2027 and would focus on vaccines for respiratory diseases.',
  ['their', 'it’s', 'its', 'its’'], 'C',
  'The research center belongs to "The biotechnology company," a singular noun, so the blank needs the singular possessive pronoun "its" (choice C). "Their" is plural, "it’s" is a contraction meaning "it is," and "its’" is not a word in standard English.',
  {'A': '"Their" is plural, but it refers to "The biotechnology company," which is singular.', 'B': '"It’s" means "it is," which does not make sense before "new research center."', 'D': '"Its’" is not a standard English word; the possessive form is "its."'})
