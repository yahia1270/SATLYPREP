# Batch 11: R&W near-duplicates. Each flagged item gets a new topic (same skill and logic type) so it no
# longer recycles another item's scenario; answer-length cues and short passages are fixed at the same time.
P = {}
W = 'Near-duplicate of another item (same scenario and answer logic): rewritten on a new topic with the same skill; distractors balanced in length; full explanation and hints.'
def S(code, passage, choices, key, body, hints, prompt=None, evidence=None, difficulty=None):
    if evidence is None and passage.startswith('While researching'): evidence = passage.split('\n')[-1]
    rwset(CUR, P, code, passage, choices, key, body, hints, prompt=prompt, evidence=evidence, difficulty=difficulty, why=W)
def notes(items, goal):
    return 'While researching a topic, a student has taken the following notes:\n\n' + '\n'.join('• ' + i for i in items) + '\n\nThe student wants to ' + goal
QW = 'Which choice completes the text with the most logical and precise word or phrase?'

S('RW-BND-092', 'Lake Baikal in southern Siberia is the deepest lake on ______ in some places its floor lies more than 1,600 meters below the surface, and it holds roughly a fifth of the world’s unfrozen fresh surface water.',
  ['Earth', 'Earth, and,', 'Earth—', 'Earth,'], 'C',
  'Two independent clauses meet at the blank: "Lake Baikal … is the deepest lake on Earth" and "in some places its floor lies more than 1,600 meters below the surface." A dash can join two independent clauses when the second elaborates on the first, as it does here, so choice C is correct. Choice A runs the clauses together. Choice D joins them with only a comma, a comma splice. Choice B adds an incorrect comma after "and."',
  {'A': 'Without punctuation, the two independent clauses run together, creating a run-on sentence.', 'B': 'A comma does not follow the conjunction "and"; the comma, if used, goes before it.', 'D': 'A comma alone cannot join two independent clauses; that creates a comma splice.'})
S('RW-CID-044', 'Desert locusts can exist in two strikingly different forms. When their numbers are low, they are shy, green, and solitary; when crowded, they turn yellow and black, become highly active, and gather into swarms that can cover hundreds of square kilometers. Researchers have found that the switch does not depend on a locust’s genes but on crowding itself: repeated touching of a locust’s hind legs by other locusts raises levels of serotonin in its nervous system, triggering the change within a few hours.',
  ['Desert locusts are more dangerous in their swarming form, which explains why swarms damage so many crops.',
   'Whether a desert locust lives alone or joins a swarm depends on crowding, which triggers a chemical change.',
   'Desert locusts inherit either the solitary form or the swarming form from their parents, as genetic studies show.',
   'Desert locusts change color when crowded in order to warn predators that they have become toxic.'], 'B',
  'The text describes the two forms of the desert locust and then reports the key finding: the switch depends "on crowding itself," which raises serotonin and triggers the change. Choice B states this main idea. Choice A introduces crop damage, which the text never mentions. Choice C contradicts the finding that the switch "does not depend on a locust’s genes." Choice D invents a purpose for the color change.',
  {'A': 'The text does not discuss crop damage or compare how dangerous the two forms are.', 'C': 'The text says the switch "does not depend on a locust’s genes."', 'D': 'The text does not say why the colors change or mention toxicity.'},
  prompt='Which choice best states the main idea of the text?', difficulty='medium')
S('RW-CID-061', 'For decades, historians assumed that the ancient Maya city of Tikal was abandoned suddenly after a single catastrophic drought in the ninth century. Analysis of sediment layers from the city’s central reservoirs, however, shows that mercury and toxic algae built up in the water over many years before the city emptied. The researchers suggest that residents left gradually as the water supply on which they depended became unsafe to drink.',
  ['Evidence from Tikal’s reservoirs suggests the city was abandoned gradually as its water became polluted.',
   'Sediment analysis can show historians the exact year in which an ancient city was finally abandoned.',
   'Tikal’s residents left the city after invaders deliberately poisoned its central reservoirs with mercury.',
   'Tikal was abandoned suddenly in the ninth century after a single catastrophic drought struck the region.'], 'A',
  'The text presents an older assumption (sudden abandonment after a drought) and then evidence that challenges it: pollutants built up over many years, suggesting residents left gradually as their water became unsafe. Choice A states this main idea. Choice B overstates what the analysis shows. Choice C invents invaders. Choice D repeats the assumption that the text challenges.',
  {'B': 'The text says pollution built up over many years; it does not say the analysis gives an exact year.', 'C': 'The text never mentions invaders or deliberate poisoning.', 'D': 'This is the older assumption that the reservoir evidence calls into question.'},
  prompt='Which choice best states the main idea of the text?', difficulty='medium')
S('RW-COE-026', 'A school researcher hypothesizes that short outdoor breaks during the school day improve students’ ability to concentrate in afternoon classes, rather than simply being more popular with students who already concentrate well.',
  ['Students randomly assigned to a fifteen-minute outdoor break before afternoon classes scored higher on concentration tests than similar students who stayed indoors.',
   'Students who spend more time outdoors on weekends reported enjoying school more than students who spend most weekend time indoors.',
   'Most students surveyed said they would prefer a longer lunch period to a separate fifteen-minute outdoor break in the afternoon.',
   'On most school days, students’ scores on concentration tests were lower in afternoon classes than in morning classes.'], 'A',
  'The hypothesis is causal: outdoor breaks improve afternoon concentration. Choice A describes a randomized comparison in which the students given an outdoor break concentrated better, which directly supports that claim. Choice B concerns enjoyment and weekend habits. Choice C reports preferences. Choice D describes a morning–afternoon difference but says nothing about breaks.',
  {'B': 'This concerns enjoyment of school and weekend habits, not concentration after an outdoor break.', 'C': 'Students’ preferences do not show whether outdoor breaks improve concentration.', 'D': 'This shows that concentration drops in the afternoon but not that outdoor breaks improve it.'},
  prompt='Which finding, if true, would most directly support the researcher’s hypothesis?', difficulty='medium')
S('RW-COE-193', 'A psychologist hypothesizes that taking handwritten notes during a lecture leads to a deeper understanding of the material than typing notes on a laptop, because writing by hand is slower and forces students to summarize ideas in their own words.',
  ['Students who typed their notes recorded nearly twice as many words per lecture as students who wrote their notes by hand.',
   'Most students surveyed said they preferred typing their notes because typing was faster than writing by hand.',
   'Students who typed their notes finished reviewing them before an exam more quickly than students with handwritten notes.',
   'Students who took handwritten notes later answered more conceptual questions correctly than students who typed notes during the same lecture.'], 'D',
  'The hypothesis predicts that handwritten notes lead to deeper understanding. Choice D supports it directly: students who wrote by hand answered more conceptual questions correctly after the same lecture. Choice A shows that typists recorded more words, which concerns quantity, not understanding. Choice B reports preferences. Choice C concerns review speed, not understanding.',
  {'A': 'Recording more words shows how much students wrote, not how well they understood.', 'B': 'Preferences do not show which method leads to better understanding.', 'C': 'Reviewing notes faster does not show deeper understanding.'},
  prompt='Which finding, if true, would most directly support the psychologist’s hypothesis?', difficulty='medium')
S('RW-CTC-059', 'Text 1\nIn films, advertisements, and sports mascots, Viking warriors are routinely shown wearing helmets with horns, an image many people take to be historically accurate.\n\nText 2\nArchaeologists note that no horned helmet has ever been found in a Viking-age warrior’s grave; the only well-preserved Viking helmet, discovered in Norway, is a plain iron cap. Historians trace the popular image largely to costume designs created for productions of Richard Wagner’s operas in the 1870s.',
  ['By suggesting that Vikings wore horned helmets only during religious ceremonies rather than in battle',
   'By arguing that the image lacks archaeological support and tracing where it most likely came from',
   'By agreeing that horned helmets were common but explaining that few of them have survived intact',
   'By claiming that the helmets in Wagner’s operas were modeled on ones found in Viking graves'], 'B',
  'Text 2 makes two points: no horned helmet has been found in a Viking-age grave, and the popular image probably comes from costumes designed for Wagner’s operas. Choice B captures both. Choice A invents a ceremonial use that Text 2 never mentions. Choice C accepts the claim that Text 2 rejects. Choice D contradicts Text 2, which says no horned helmets have been found in Viking graves.',
  {'A': 'Text 2 does not discuss ceremonial helmets; it says no horned helmet has been found at all.', 'C': 'Text 2 rejects the idea that Vikings wore horned helmets; it does not blame poor survival.', 'D': 'Text 2 says no horned helmet has been found in a Viking grave, so the costumes could not be copies.'},
  prompt='Based on the texts, how would the archaeologists and historians in Text 2 most likely respond to the image described in Text 1?', difficulty='medium')
S('RW-CTC-079', 'Text 1\nSome psychologists argue that growing up speaking two languages gives children a general cognitive advantage: because bilingual children constantly switch between languages, they claim, these children become better at controlling attention and ignoring distractions in all kinds of tasks.\n\nText 2\nOther researchers point out that several large studies with careful controls for family income and education have found no such advantage, and they suggest that early positive results may have been inflated because studies with striking findings are more likely to be published. These researchers do not dispute that bilingualism has real benefits, such as access to more people and cultures, but they question whether it improves attention control in general.',
  ['By arguing that learning two languages at once harms children’s ability to concentrate on difficult tasks',
   'By claiming that only studies of adults, not of children, have found evidence for any cognitive advantage',
   'By agreeing that the advantage exists but noting that it appears only in children from wealthy families',
   'By granting that bilingualism has benefits while questioning the evidence for a general cognitive advantage'], 'D',
  'Text 2 does not deny that bilingualism is valuable, but it points to large, well-controlled studies that found no general cognitive advantage and suggests that early results were inflated. Choice D captures that position. Choice A goes too far; Text 2 does not claim bilingualism harms concentration. Choice B invents a contrast between adults and children. Choice C misreads Text 2’s point about controls for income as a finding about wealthy families.',
  {'A': 'Text 2 questions an advantage; it does not claim that bilingualism harms concentration.', 'B': 'Text 2 does not distinguish between studies of adults and studies of children.', 'C': 'Text 2 mentions income only as something careful studies controlled for; it does not say the advantage appears in wealthy families.'},
  prompt='Based on the texts, how would the researchers in Text 2 most likely respond to the argument in Text 1?', difficulty='hard')
S('RW-CTC-081', 'Text 1\nFor much of the twentieth century, doctors commonly advised patients with sudden lower-back pain to stay in bed for several days, on the assumption that rest would allow injured tissues to heal.\n\nText 2\nControlled trials conducted since the 1990s have found that patients who rest in bed generally recover more slowly than patients who stay as active as their pain allows. As a result, most current guidelines discourage bed rest for ordinary back pain, though they still recommend avoiding activities that cause severe pain.',
  ['As the standard recommendation that most current medical guidelines still give for ordinary back pain',
   'As based on an assumption about rest and healing that later research has largely failed to support',
   'As harmful only to patients whose back pain was caused by a sudden injury rather than by poor posture',
   'As focused too narrowly on back pain instead of on other conditions that also require bed rest'], 'B',
  'Text 2 reports that patients who rest in bed recover more slowly than those who stay active, and that guidelines now discourage bed rest. The author would therefore see the older advice as resting on an assumption (that rest helps healing) that later research did not support, as in choice B. Choice A contradicts the statement that guidelines now discourage bed rest. Choice C invents a distinction between causes of pain. Choice D introduces other conditions that Text 2 never discusses.',
  {'A': 'Text 2 says most current guidelines discourage bed rest for ordinary back pain.', 'C': 'Text 2 does not distinguish between causes of back pain.', 'D': 'Text 2 does not discuss any other conditions.'},
  prompt='Based on the texts, how would the author of Text 2 most likely characterize the advice described in Text 1?', difficulty='medium')
S('RW-FSS-169', 'The Porcupine caribou herd, which numbers about 200,000 animals, ______ more than 1,000 kilometers each year between its calving grounds on Alaska’s coastal plain and its winter range in the Yukon, one of the longest land migrations of any mammal.',
  ['travel', 'are traveling', 'travels', 'have traveled'], 'C',
  'The subject is "The Porcupine caribou herd," a singular collective noun; the clause "which numbers about 200,000 animals" describes it. A singular subject needs a singular verb, and "each year" calls for the simple present, so "travels" (choice C) is correct. "Travel," "are traveling," and "have traveled" are plural forms that agree with "animals" rather than with the subject.',
  {'A': '"Travel" agrees with "animals," but the subject, "herd," is singular.', 'B': '"Are traveling" is plural, but the subject, "herd," is singular.', 'D': '"Have traveled" is plural, but the subject, "herd," is singular.'}, difficulty='medium')
S('RW-INF-050', 'In many unrelated languages, the word for the cuckoo sounds strikingly similar: Kuckuck in German, kakkō in Japanese, cuco in Spanish, and cuckoo in English. Linguists note that each of these words imitates the bird’s distinctive two-note call. If that is the case, the similarity among these words is most likely ______',
  ['proof that German, Japanese, Spanish, and English all descend from a single ancient language.',
   'limited to languages spoken in regions where cuckoos are especially common or easy to hear.',
   'evidence that speakers of these languages long ago borrowed the word directly from one another.',
   'a result of each language imitating the same natural sound rather than a sign of shared ancestry.'], 'D',
  'If each word imitates the bird’s call, the similarity would arise independently in each language because speakers are copying the same sound. Choice D states this conclusion. Choice A draws the opposite conclusion, treating the similarity as evidence of a common ancestor. Choice B adds a geographic limit the text does not support. Choice C proposes borrowing, which the imitation explanation makes unnecessary.',
  {'A': 'If the words imitate the same sound, their similarity does not require a shared ancestor.', 'B': 'The text gives no information about where cuckoos are common.', 'C': 'The imitation explanation accounts for the similarity without any borrowing between languages.'},
  prompt='Which choice most logically completes the text?', difficulty='medium')
S('RW-RSY-038', notes(['Ingenuity was a small helicopter carried to Mars by the Perseverance rover, which landed in 2021.',
                       'Mars’s atmosphere is only about 1 percent as dense as Earth’s.',
                       'To generate enough lift in such thin air, Ingenuity’s rotors spun at about 2,400 revolutions per minute, several times faster than a typical helicopter’s rotors.',
                       'Ingenuity was planned to make five flights but completed seventy-two.',
                       'Its two rotors were each about 1.2 meters across.'],
                      'explain why Ingenuity’s rotors had to spin so fast.'),
  ['Ingenuity, carried to Mars by the Perseverance rover in 2021, completed seventy-two flights, far more than the five that were planned.',
   'Ingenuity’s two rotors, each about 1.2 meters across, spun at about 2,400 revolutions per minute during its flights on Mars.',
   'Because Mars’s atmosphere is only about 1 percent as dense as Earth’s, Ingenuity’s rotors had to spin very fast to generate enough lift.',
   'Mars’s atmosphere is only about 1 percent as dense as Earth’s, which makes conditions on the planet very different from those on Earth.'], 'C',
  'The goal is to explain why the rotors spun so fast, so the sentence must connect the cause (Mars’s thin atmosphere) to the result (fast rotors needed for lift). Choice C does both. Choice A describes the number of flights. Choice B states how fast the rotors spun but not why. Choice D gives the cause but never connects it to the rotors.',
  {'A': 'This describes how many flights Ingenuity made, not why its rotors spun fast.', 'B': 'This gives the rotor speed but not the reason for it.', 'D': 'This mentions the thin atmosphere but does not connect it to the rotors.'},
  prompt='Which choice most effectively uses relevant information from the notes to accomplish this goal?', difficulty='medium')
S('RW-RSY-092', notes(['Louis Braille, a French student who was blind, developed a reading system based on raised dots.',
                       'He published the system in 1829, when he was twenty years old.',
                       'France made braille its official reading and writing system for blind people in 1854.',
                       'By the early twentieth century, braille had been adopted in much of the world.',
                       'Each braille character is formed from a cell of up to six raised dots.'],
                      'emphasize how young Louis Braille was when he created his system.'),
  ['Each braille character is formed from a cell of up to six raised dots that readers feel with their fingertips.',
   'France made braille its official reading and writing system for blind people in 1854, decades after it was invented.',
   'Louis Braille was only twenty years old when he published, in 1829, the raised-dot system that now bears his name.',
   'By the early twentieth century, the reading system created by Louis Braille had been adopted in much of the world.'], 'C',
  'The goal is to emphasize Braille’s youth, so the sentence must include his age. Choice C states that he was "only twenty years old" when he published the system. Choice A explains how the characters are formed. Choice B gives the date of official adoption in France. Choice D describes how widely the system spread. None of these mentions Braille’s age.',
  {'A': 'This explains how braille characters work, not how young Braille was.', 'B': 'This gives the date of official adoption, not Braille’s age.', 'D': 'This describes how widely braille spread, not Braille’s age.'},
  prompt='Which choice most effectively uses relevant information from the notes to accomplish this goal?', difficulty='medium')
S('RW-RSY-133', notes(['An Armillaria fungus in Oregon’s Malheur National Forest spreads underground through a network of root-like strands.',
                       'The fungus covers about 910 hectares.',
                       'Genetic tests on samples taken from across the area showed that the samples were genetically identical.',
                       'Scientists therefore consider it a single organism, one of the largest on Earth.',
                       'It is estimated to be thousands of years old.'],
                      'explain why scientists consider the fungus a single organism.'),
  ['The Armillaria fungus in Oregon’s Malheur National Forest covers about 910 hectares and may be thousands of years old.',
   'Scientists consider the fungus one organism because samples from across its 910 hectares, linked underground, are genetically identical.',
   'An Armillaria fungus in Oregon spreads underground through a network of strands that resemble the roots of plants.',
   'Estimated to be thousands of years old, the Oregon fungus is considered one of the largest organisms on Earth.'], 'B',
  'The goal is to explain why the fungus counts as a single organism, so the sentence must give the reason: samples from across the area are genetically identical and connected underground. Choice B does this. Choice A gives size and age. Choice C describes how the fungus spreads. Choice D states the conclusion without the reason behind it.',
  {'A': 'Size and age do not explain why the fungus counts as one organism.', 'C': 'This describes how the fungus spreads but not why scientists consider it one organism.', 'D': 'This states that it is considered one organism without giving the genetic evidence.'},
  prompt='Which choice most effectively uses relevant information from the notes to accomplish this goal?', difficulty='hard')
S('RW-TSP-054', 'Each autumn, monarch butterflies from eastern North America fly as far as 4,000 kilometers to a few mountain forests in central Mexico. The journey is all the more remarkable because no single butterfly makes the round trip: the monarchs that fly south are several generations removed from those that left Mexico the previous spring, so none has ever seen the forests before. Researchers have proposed that the butterflies navigate using a sun compass corrected by an internal clock located partly in their antennae.',
  ['It describes an ability, explains in detail how it works, and then compares it with abilities of other insects.',
   'It compares two competing explanations for monarch navigation and argues in favor of one of them.',
   'It presents a hypothesis about monarch navigation, offers evidence against it, and rejects the hypothesis.',
   'It describes an ability, identifies a fact that makes the ability puzzling, and mentions a possible explanation.'], 'D',
  'The first sentence describes the monarchs’ long migration, the second explains why it is puzzling (no individual has made the trip before), and the third mentions a proposed explanation (a sun compass and internal clock). Choice D describes this structure. Choice A is wrong because the text neither explains the mechanism in detail nor compares other insects. Choice B is wrong because only one explanation is mentioned. Choice C is wrong because the text proposes an explanation rather than rejecting one.',
  {'A': 'The text does not explain the mechanism in detail or compare monarchs with other insects.', 'B': 'Only one explanation is mentioned, and the text does not argue for it.', 'C': 'The text raises a puzzle and mentions a possible explanation; it does not test and reject a hypothesis.'},
  prompt='Which choice best describes the overall structure of the text?', difficulty='medium')
S('RW-WIC-106', 'The poet’s late work is deliberately ______: she abandoned the elaborate imagery of her early collections in favor of short, plain lines that rarely run longer than five words.',
  ['flamboyant', 'spare', 'eclectic', 'provisional'], 'B',
  'The colon introduces a description of the late work: plain lines of no more than about five words, with elaborate imagery abandoned. "Spare," meaning simple and lacking ornament, fits that description, so choice B is correct. "Flamboyant" means showy, the opposite. "Eclectic" means drawing from many styles, which the text does not suggest. "Provisional" means temporary, which does not describe the poems’ style.',
  {'A': '"Flamboyant" means showy and elaborate, the opposite of plain, short lines.', 'C': '"Eclectic" means drawing on many styles, but the text describes a single plain style.', 'D': '"Provisional" means temporary; nothing suggests the poems are meant to be temporary.'}, prompt=QW, difficulty='medium')
S('RW-WIC-146', 'Once home to thousands of nesting seabirds, the island’s colony ______ steadily over the following decades after rats arrived on supply ships and began raiding nests for eggs and chicks.',
  ['flourished', 'stabilized', 'dwindled', 'fluctuated'], 'C',
  'The colony was once large, and rats then began raiding nests for eggs and chicks, so the colony must have shrunk over time. "Dwindled," meaning gradually became smaller, fits the steady decline, so choice C is correct. "Flourished" means thrived, the opposite. "Stabilized" means stopped changing. "Fluctuated" suggests rising and falling, which conflicts with "steadily."',
  {'A': '"Flourished" means thrived, but rats raiding nests would reduce the colony.', 'B': '"Stabilized" means stopped changing, but the colony kept losing birds.', 'D': '"Fluctuated" means rose and fell, which conflicts with a steady decline.'}, prompt=QW, difficulty='easy')
S('RW-WIC-150', 'Although the observatory’s great telescope lens was ground by hand in the 1880s, it remains entirely ______: astronomers there still use it each season to measure the orbits of double stars.',
  ['serviceable', 'hazardous', 'obscure', 'ornamental'], 'A',
  'The text says astronomers "still use it each season" to measure star orbits, so the lens must still work well. "Serviceable," meaning able to be used for its purpose, fits, so choice A is correct. "Hazardous" means dangerous, which nothing suggests. "Obscure" means little known or unclear, which does not fit a lens in regular use. "Ornamental" means decorative, but the lens is valued for its use.',
  {'B': '"Hazardous" means dangerous; nothing in the text suggests the lens is dangerous.', 'C': '"Obscure" means little known or unclear, which does not describe a lens in regular scientific use.', 'D': '"Ornamental" means decorative, but the lens is still used for real measurements.'}, prompt=QW, difficulty='medium')
S('RW-WIC-159', 'The composer’s score appears ______ at first glance, a single melody over a few sustained notes, but performers soon discover that its constantly shifting rhythms demand intense concentration.',
  ['dilapidated', 'austere', 'extravagant', 'provisional'], 'B',
  'The first impression described is "a single melody over a few sustained notes," which suggests simplicity, and "but" sets up a contrast with the demanding rhythms. "Austere," meaning stark and plain, fits the first impression, so choice B is correct. "Dilapidated" means run-down. "Extravagant" means excessive or lavish, the opposite of a sparse score. "Provisional" means temporary.',
  {'A': '"Dilapidated" means run-down from neglect, which does not describe how a score looks.', 'C': '"Extravagant" means lavish, the opposite of a single melody over a few notes.', 'D': '"Provisional" means temporary, which does not describe the score’s first impression.'}, prompt=QW, difficulty='hard')
S('RW-WIC-162', 'To ______ the shortage of nurses in rural clinics, the province offered to repay the student loans of nursing graduates who agreed to work in remote communities for at least five years.',
  ['document', 'anticipate', 'alleviate', 'exacerbate'], 'C',
  'The province offers an incentive to bring nurses to rural clinics, so its goal is to reduce the shortage. "Alleviate," meaning make less severe, fits, so choice C is correct. "Document" means record, but repaying loans is a remedy, not a record. "Anticipate" means expect, but the shortage already exists. "Exacerbate" means make worse, the opposite of the program’s purpose.',
  {'A': '"Document" means record; repaying loans is meant to fix the shortage, not record it.', 'B': '"Anticipate" means expect in advance, but the shortage already exists.', 'D': '"Exacerbate" means make worse, the opposite of what an incentive for nurses would do.'}, prompt=QW, difficulty='medium')
