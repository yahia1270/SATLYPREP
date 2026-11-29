# Batch 12-07: Form/Structure/Sense items with short passages and/or thin explanations.
P = {}
def X(code, pre, post, body, hints, **kw): rwext(CUR, P, code, pre, post, body, hints, **kw)
def KC(c): return CUR[c]['choice' + CUR[c]['correctChoice']]
def others(c): return [L for L in 'ABCD' if L != CUR[c]['correctChoice']]
def agree(c, subj, num, between=None):
    k = CUR[c]['correctChoice']; kc = KC(c)
    mid = f' The words between the subject and the blank ({between}) describe it but do not change its number.' if between else ''
    body = (f'The subject is {subj}, which is {num}.{mid} A {num} subject needs a {num} verb, so "{kc}" (choice {k}) is correct. '
            f'The other choices are {"plural" if num == "singular" else "singular"} forms that do not agree with the subject.')
    hints = {L: f'"{CUR[c]["choice" + L]}" is {"plural" if num == "singular" else "singular"}, but the subject, {subj}, is {num}.' for L in others(c)}
    return body, hints
def finite(c, subj):
    k = CUR[c]['correctChoice']; kc = KC(c)
    body = (f'The subject, {subj}, needs a main verb; the phrases set off by commas only describe it. "{kc}" (choice {k}) is the only finite verb among the choices. '
            'The other choices are nonfinite forms (an infinitive or a participle), which cannot serve as a main verb, so they would leave the sentence incomplete.')
    hints = {L: f'"{CUR[c]["choice" + L]}" is a nonfinite form, so the sentence would have no main verb.' for L in others(c)}
    return body, hints
def modifier(c, phrase, doer):
    k = CUR[c]['correctChoice']
    body = (f'The opening phrase, "{phrase}," describes {doer}, so {doer} must come immediately after the comma. Only choice {k} places {doer} there. '
            'Each other choice puts something else right after the phrase, so the sentence says that thing did the action, which is illogical.')
    return body
def poss(c, owner, kind):
    k = CUR[c]['correctChoice']; kc = KC(c)
    return f'The blank needs a {kind} possessive form because the following noun belongs to {owner}. "{kc}" (choice {k}) is that form. The other choices either show no possession, are the wrong number, or are not standard English.'

b, h = agree('RW-FSS-075', '"The committee"', 'singular')
X('RW-FSS-075', 'Engineers have spent months examining the steel supports of the collapsed bridge.', '',
  'The blank needs a subject pronoun for the clause "___ would release the final report," and it refers to "The committee," a singular noun. "It" (choice C) is the singular subject pronoun. "Its" and "their" are possessive, not subject, pronouns, and "they" is plural.',
  {'A': '"Its" is possessive; the clause needs a subject pronoun.', 'B': '"They" is plural, but it refers to "The committee," which is singular.', 'D': '"Their" is possessive and plural; the clause needs a singular subject pronoun.'})
X('RW-FSS-076', '', '', poss('RW-FSS-076', 'Vincent van Gogh, one person', 'singular') + ' "Vincent van Gogh" alone shows no possession, "Goghs" is not possessive, and "Goghs’" is a plural possessive.',
  {'B': 'Without an apostrophe and -s, the name does not show that the works belong to van Gogh.', 'C': '"Goghs" is neither possessive nor the correct form of his name.', 'D': '"Goghs’" is a plural possessive, but the works belong to one person.'})
X('RW-FSS-079', 'Warmer springs and later autumn frosts are already changing agriculture in parts of Canada and northern Europe.', '',
  'The phrase "by 2050" sets up a future deadline by which an action will be complete. The future perfect, "will have lengthened" (choice C), expresses that. "Lengthened" and "had lengthened" refer to the past, and "have lengthened" refers to a change that has already happened by now, not by 2050.', CUR['RW-FSS-079'] and {L: CUR['RW-FSS-079']['hint' + L] for L in others('RW-FSS-079')})
X('RW-FSS-080', '', 'Its annual floods once deposited a fresh layer of fertile silt across the surrounding fields.',
  modifier('RW-FSS-080', 'Stretching more than 6,600 kilometers from central Africa to the Mediterranean Sea', '"the Nile"'),
  {L: CUR['RW-FSS-080']['hint' + L] for L in others('RW-FSS-080')})
X('RW-FSS-081', '', 'Many of the songs describe farming rituals tied to the planting and harvesting of potatoes.',
  modifier('RW-FSS-081', 'While conducting fieldwork in the Peruvian Andes', '"anthropologist Elena Ruiz"'),
  {'A': 'This makes "recordings" the subject, so it says the recordings conducted fieldwork.', 'B': 'This makes "songs" the subject, so it says the songs conducted fieldwork.', 'D': 'This makes "the songs" the subject, so it says the songs conducted fieldwork.'})
b, h = finite('RW-FSS-082', '"The Hubble Space Telescope"'); X('RW-FSS-082', '', '', b, h)
b, h = finite('RW-FSS-083', '"chemist Stephanie Kwolek"'); X('RW-FSS-083', '', '', b, h)
X('RW-FSS-085', 'Satellite images and rainfall records show that the desert’s southern edge has shifted considerably over the past century.', '',
  'In a sentence beginning with "There," the subject comes after the verb. Here the subject is "several reasons," which is plural, so the plural verb "are" (choice C) is correct. "Is," "has been," and "was" are singular.',
  {'A': '"Is" is singular, but the subject, "several reasons," is plural.', 'B': '"Has been" is singular, but the subject, "several reasons," is plural.', 'D': '"Was" is singular, but the subject, "several reasons," is plural.'})
X('RW-FSS-086', '', 'In laboratory tests, octopuses have learned to open screw-top jars and to navigate simple mazes.',
  'The blank refers back to "the octopus," a singular noun, and it shows possession of "ability." The singular possessive pronoun "its" (choice B) is correct. "They’re" means "they are," "it’s" means "it is," and "their" is plural.',
  {'A': '"They’re" means "they are," which does not fit before "ability."', 'C': '"It’s" means "it is," which does not fit before "ability."', 'D': '"Their" is plural, but it refers to "the octopus," which is singular.'})
b, h = agree('RW-FSS-087', '"The discovery"', 'singular', '"of thousands of clay tablets in the ancient city of Ebla, in present-day Syria"')
X('RW-FSS-087', '', '', b.replace('The other choices are plural forms', 'The other choices are plural forms (agreeing with "tablets")'), h)
b, h = agree('RW-FSS-089', '"The variety"', 'singular', '"of birdsong heard in a tropical rainforest at dawn"'); X('RW-FSS-089', '', '', b, h)
X('RW-FSS-090', '', 'Spanish chroniclers reported that the cords recorded census data, tribute payments, and possibly even stories.',
  'The administrators belong to "the Inca Empire," a singular noun, so the blank needs the singular possessive pronoun "its" (choice D). "Their" is plural, "they’re" means "they are," and "it’s" means "it is."',
  {L: CUR['RW-FSS-090']['hint' + L] for L in others('RW-FSS-090')} | {'B': '"Their" is plural, but the administrators belong to "the Inca Empire," which is singular.'})
X('RW-FSS-091', '', '',
  'The pronoun refers to "the scientists," a plural noun, so the plural pronoun "they" (choice D) is correct. "He" is singular, "one" does not refer back to the scientists, and "it" would refer to the frog or the species rather than to the people who published.',
  {'A': '"He" is singular, but it refers to "the scientists," which is plural.', 'B': '"One" does not refer back to "the scientists."', 'C': '"It" would refer to the frog or the species, not to the scientists who published the findings.'})
X('RW-FSS-092', '', 'He later used the skill to forge a pass that helped him escape slavery in 1838.',
  'The autobiography belongs to Frederick Douglass, one man, so the blank needs the possessive pronoun "his" (choice A). "Its" is not used for people, "their" is plural, and "he’s" is a contraction of "he is."',
  {'B': '"Its" is not used to refer to a person.', 'C': '"Their" is plural, but the autobiography belongs to one person.', 'D': '"He’s" means "he is," which does not fit before "1845 autobiography."'})
X('RW-FSS-093', 'Arctic terns make the longest known migration of any animal, flying from the Arctic to Antarctica and back each year.', '',
  'The migration routes belong to many terns ("the birds’ backs"), so the blank needs a plural possessive: "Arctic terns’" (choice A). "Arctic tern’s" is singular possessive, "Arctic terns" shows no possession, and "Arctic terns’s" is not standard.',
  {'B': '"Terns’s" is not standard; a plural ending in -s takes only an apostrophe.', 'C': '"Tern’s" is singular possessive, but the routes belong to many birds.', 'D': '"Terns" has no apostrophe, so it cannot show that the routes belong to the birds.'})
X('RW-FSS-094', '', 'The new technology made it possible to produce hundreds of copies of a text in the time a scribe needed to copy one.',
  '"Before the printing press was introduced in Europe in the 1450s" sets up a past moment, and the copying happened before it and continued up to it. That calls for the past perfect, "had copied" (choice D). "Have copied" links the action to the present, "copy" is present, and "will copy" is future.',
  {'A': '"Have copied" connects the action to the present, but the copying came before a past event.', 'B': '"Copy" is present tense, but the sentence describes the past.', 'C': '"Will copy" is future tense, but the sentence describes the past.'})
X('RW-FSS-095', '', '',
  'The phrase "Since its discovery in 1930" describes a period that began in the past and continues to the present, which calls for the present perfect, "has completed" (choice C). "Will complete" is future, "had completed" needs a past reference point, and "completed" (simple past) does not fit with "since."', {L: CUR['RW-FSS-095']['hint' + L] for L in others('RW-FSS-095')})
X('RW-FSS-096', 'The city held a public vote to choose between two plans for its new history museum.', '',
  'The two designs are described in parallel: "one that used glass walls and one that ___ local stone." To keep the structure parallel, the second verb must match the first in tense, so "used" (choice A) is correct. "Will use," "has used," and "uses" all break the parallel past-tense structure.', {L: CUR['RW-FSS-096']['hint' + L] for L in others('RW-FSS-096')})
X('RW-FSS-097', '', 'Each year on August 15, the prime minister raises the flag there and addresses the nation from its ramparts.',
  modifier('RW-FSS-097', 'Originally built as a palace for the Mughal emperor Shah Jahan', '"the Red Fort in Delhi"'), {L: CUR['RW-FSS-097']['hint' + L] for L in others('RW-FSS-097')})
X('RW-FSS-098', '', 'He wrote much of his fiction at night, after long days spent handling workers’ accident claims.',
  modifier('RW-FSS-098', 'Trained as a lawyer before becoming a writer', '"Franz Kafka"'),
  {'A': 'This makes "the insurance institute" the subject, so it says the institute was trained as a lawyer.', 'B': 'This makes "Franz Kafka’s job" the subject, so it says the job was trained as a lawyer.', 'C': 'This makes "many years" the subject, so it says the years were trained as a lawyer.'})
b, h = finite('RW-FSS-099', '"The Andean condor"'); X('RW-FSS-099', '', '', b, h)
X('RW-FSS-100', '', 'The warming matches what climate models predict from rising concentrations of greenhouse gases.',
  modifier('RW-FSS-100', 'Using data from thousands of weather balloons launched since the 1950s', '"climate scientists"'), {L: CUR['RW-FSS-100']['hint' + L] for L in others('RW-FSS-100')})
X('RW-FSS-102', '', '',
  'This sentence is inverted: the subject, "its system of interlocking bronze gears," comes after the verb. "System" is singular, so the singular verb "is" (choice A) is correct. "Are," "have been," and "were" are plural forms that agree with "features," which is part of the introductory phrase, not the subject.',
  {'B': '"Are" agrees with "features," but the subject is "its system," which is singular.', 'C': '"Have been" is plural, but the subject, "its system," is singular.', 'D': '"Were" is plural, but the subject, "its system," is singular.'})
b, h = agree('RW-FSS-103', '"The towering sandstone formations"', 'plural', '"of Utah’s Arches National Park, shaped over millions of years…"'); X('RW-FSS-103', '', '', b, h)
X('RW-FSS-104', 'The restoration team hopes to return the 1920s theater to its original appearance.', '',
  'When two subjects are joined by "either … or," the verb agrees with the subject closer to it. Here that is "a detailed photograph," which is singular, so the singular verb "is" (choice B) is correct. "Have been," "were," and "are" are plural forms that agree with "blueprints," the farther subject.',
  {'A': '"Have been" is plural, but the verb must agree with the nearer subject, "a detailed photograph."', 'C': '"Were" is plural, but the nearer subject, "a detailed photograph," is singular.', 'D': '"Are" agrees with "blueprints," but the verb agrees with the nearer subject, "a detailed photograph."'})
X('RW-FSS-105', '', 'Within a year, new coral had begun growing on nearly every damaged section of the reef.',
  'The subject is the clause "What surprised the researchers most," which is treated as singular, and the sentence describes the past. The singular past-tense verb "was" (choice C) is correct. "Are," "have been," and "were" are plural forms.',
  {'A': '"Are" is plural and present tense; the clause subject is singular and the sentence is about the past.', 'B': '"Have been" is plural, but the clause subject is singular.', 'D': '"Were" is plural, but the clause subject is singular.'})
b, h = agree('RW-FSS-106', '"Physics"', 'singular', '"often considered the most fundamental of the natural sciences"'); X('RW-FSS-106', '', '', b + ' Although "physics" ends in -s, it is a singular noun naming a field of study.', h)
X('RW-FSS-107', '', 'The decision ended one of the longest civil trials in the county’s history.',
  'The verdict belongs to "The jury," a singular collective noun acting as a unit, so the blank needs the singular possessive pronoun "its" (choice A). "It’s" means "it is," "there" refers to a place, and "their" is plural.',
  {'B': '"It’s" means "it is," which does not fit before "verdict."', 'C': '"There" refers to a place, not to possession.', 'D': '"Their" is plural, but "The jury" acts as a single unit here.'})
X('RW-FSS-109', '', 'In Beloved, for example, the story emerges gradually through the memories of several characters.',
  poss('RW-FSS-109', 'Toni Morrison, one person', 'singular') + ' "Morrison" alone shows no possession, "Morrisons" is plural and not possessive, and "Morrisons’" is a plural possessive.',
  {'A': '"Morrisons" is plural and has no apostrophe, so it cannot show possession.', 'B': '"Morrisons’" is a plural possessive, but the use belongs to one person.', 'C': 'Without an apostrophe and -s, "Morrison" does not show that the use is hers.'})
X('RW-FSS-111', '', '',
  'The phrase "in 1869" places the event at a specific time in the past, so the simple past "drove" (choice C) is correct. "Will drive" is future, "drive" is present, and "have driven" (present perfect) is not used with a specific past date.', {L: CUR['RW-FSS-111']['hint' + L] for L in others('RW-FSS-111')})
