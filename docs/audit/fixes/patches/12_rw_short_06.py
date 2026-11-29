# Batch 12-06: Command of Evidence (answer-length cue, short claims) and Form/Structure/Sense items.
P = {}
def X(code, pre, post, body, hints, choices=None, **kw): rwext(CUR, P, code, pre, post, body, hints, choices=choices, **kw)
def K(code, L): return CUR[code]['choice' + L]
KEEP = lambda c: {L: CUR[c]['hint' + L] for L in 'ABCD' if L != CUR[c]['correctChoice']}

X('RW-COE-033', '', '',
  'The table shows average sleep falling at every step: 7.6 hours in 9th grade, 7.2 in 10th, 6.8 in 11th, and 6.5 in 12th. Choice A accurately describes that steady decrease. Choice B is wrong because sleep fell between 10th and 11th grade. Choice C is wrong because the values differ. Choice D is wrong because 12th graders slept the least.',
  {'B': 'Sleep fell from 7.2 to 6.8 hours between 10th and 11th grade.', 'C': 'The averages differ from grade to grade.', 'D': '12th graders slept the least, 6.5 hours.'},
  choices=[K('RW-COE-033', 'A'), 'increased slightly between 10th and 11th grade before falling again among 12th graders.',
           'stayed at roughly the same level for every grade, at between 7 and 8 hours per night.',
           'was highest among 12th graders, who reported sleeping 7.6 hours per night on average.'])
X('RW-COE-035', 'Dogs have roughly 300 million scent receptors, compared with about 6 million in humans.', '',
  'The hypothesis is that dogs can detect certain diseases by smell. Choice A supports it directly: trained dogs identified samples from patients with the disease far more often than chance. Choice B concerns search-and-rescue work, choice C shows only that dogs have keen noses, and choice D concerns obedience; none shows that dogs detect disease.',
  {'B': 'Finding missing people shows tracking ability, not the ability to detect disease.', 'C': 'A keen sense of smell makes the hypothesis plausible but does not show that dogs can detect disease.', 'D': 'Following commands is unrelated to detecting disease by smell.'},
  choices=[K('RW-COE-035', 'A'), 'Some dogs are trained to find missing people by following the scent of clothing they have worn.',
           'Dogs have a much keener sense of smell than humans, with far more scent receptors in their noses.',
           'Dogs can be trained to follow dozens of commands and to respond to signals from their handlers.'])
X('RW-COE-036', '', '',
  'The statement claims that household water use declined steadily. Choice C supports it by giving the change across the whole period, from 520 liters per day in 2015 to 400 in 2024. Choice A is false because use fell between 2018 and 2021. Choice B is false because 2015 had the highest use. Choice D gives a single year’s value, which does not show a decline.',
  {'A': 'Use fell from 470 to 430 liters between 2018 and 2021.', 'B': '2015 had the highest use, 520 liters, not the lowest.', 'D': 'One year’s figure does not show that use declined over time.'},
  choices=['rising briefly between 2018 and 2021 before falling to its lowest level in 2024.',
           'with the lowest use of the period recorded in 2015, at 520 liters per day.',
           K('RW-COE-036', 'C'), 'reaching 470 liters per day in 2018, three years after the first measurement.'])
X('RW-COE-081', '', 'Okonkwo’s determination never to resemble his father, whom he considers weak, drives many of his harshest choices.',
  'The claim is that Okonkwo’s fear of appearing weak shapes his actions. Choice B states that "his whole life was dominated by fear, the fear of failure and of weakness," which directly supports the claim. Choice A is about the passage of time, choice C is about his fame, and choice D describes his appearance.',
  {'A': 'This line is about how long ago something happened, not about Okonkwo’s fear.', 'C': 'This describes Okonkwo’s fame, not his fear of weakness.', 'D': 'This describes his appearance, not the fear that shapes his actions.'})
X('RW-COE-087', 'Octopuses are known for their intelligence: they can open jars, navigate mazes, and solve simple puzzles.', '',
  'The hypothesis is that octopuses recognize individual humans and distinguish between people who treat them differently. Choice C supports it directly: the octopuses treated the feeder and the unpleasant keeper differently even when both wore the same clothing. Choices A, B, and D concern escaping, neuron counts, and camouflage, none of which shows recognition of individual people.',
  {'A': 'Escaping from tanks shows problem solving, not recognition of individual people.', 'B': 'A large number of neurons makes recognition possible but does not show it.', 'D': 'Changing color is camouflage, not recognition of individual humans.'},
  choices=['Octopuses kept in aquariums often escape from their tanks at night, sometimes squeezing through small gaps.',
           'Octopuses have about 500 million neurons, a number comparable to that of some mammals such as dogs.',
           K('RW-COE-087', 'C'),
           'Octopuses can change the color and texture of their skin in a fraction of a second to match their surroundings.'])
X('RW-COE-091', '', '',
  'The claim is that prices fell most sharply early in the period. Choice B compares the declines in each period—1.25 dollars from 2010 to 2014, then 0.35 and 0.13 dollars—showing the largest drop came first. Choices A and C each give a single year’s price, and choice D says only that prices fell, without showing when the decline was sharpest (and the table does not show every year).',
  {'A': 'The highest price alone does not show when prices fell most sharply.', 'C': 'The lowest price alone does not show when prices fell most sharply.', 'D': 'This does not compare periods, and the table does not show every year.'},
  choices=['prices were highest at the start of the period, at 2.00 dollars per watt in 2010.', K('RW-COE-091', 'B'),
           'prices were lowest at the end of the period, at 0.27 dollars per watt in 2022.',
           'prices fell in every year shown, reaching less than one-seventh of their 2010 level by 2022.'])
X('RW-COE-092', 'Many desert plants close their stomata during the hottest part of the day.', '',
  'The question asks which finding would weaken the hypothesis that the plant opens its stomata only at night to reduce water loss. If water loss is about the same whether the stomata are open during the day or at night (choice C), nighttime opening would not reduce water loss, undermining the hypothesis. Choices A, B, and D are all consistent with the hypothesis: a dry habitat, hot days, and stomata opening after sunset.',
  {'A': 'A dry habitat makes reducing water loss important, which fits the hypothesis.', 'B': 'Hot days would increase water loss through open stomata, which fits the hypothesis.', 'D': 'Stomata opening after sunset is what the hypothesis predicts.'},
  choices=['The plant grows in regions that receive less than 100 millimeters of rain in a typical year.',
           'Daytime temperatures in the plant’s habitat often exceed 40°C, while nights are much cooler.',
           K('RW-COE-092', 'C'),
           'The plant’s stomata were observed opening shortly after sunset and closing again around dawn.'])
X('RW-COE-165', 'In many songbird species, young males begin practicing their songs weeks before they first breed.', '',
  'The hypothesis is that the song is learned from adults rather than inherited. Choice C supports it: young birds that never heard adults developed abnormal songs, showing that hearing adults is necessary. Choices A and D concern seasonal and sex differences in singing, and choice B describes variation that could result from either learning or inheritance.',
  KEEP('RW-COE-165'),
  choices=['Adult males of the species sing much more often in spring, during the breeding season, than in fall.',
           'Birds of the species sing songs that vary slightly from one individual to another within a population.',
           K('RW-COE-165', 'C'),
           'Females of the species sing less often than males do and usually sing shorter versions of the song.'])
X('RW-COE-189', 'Some popular articles recommend keeping houseplants indoors to clean the air.', '',
  'The question asks which finding would most weaken the claim that the plant removes significant amounts of a pollutant from indoor air. Choice C does so: in real homes, rooms with and without the plant had no detectable difference in the pollutant. Choice A describes a mechanism that would make the claim more plausible, and choices B and D concern light requirements and popularity, which are unrelated.',
  KEEP('RW-COE-189'),
  choices=['The plant absorbs the pollutant through tiny pores in its leaves and breaks it down in its roots.',
           'The plant grows well in low light, which makes it easy to keep in offices and apartments.',
           K('RW-COE-189', 'C'),
           'The plant is among the most popular houseplants sold, and many buyers say it improves their rooms.'])
X('RW-COE-191', 'By flooding stretches of a stream, beaver dams create ponds, wet meadows, and channels of varying depth.', '',
  'The hypothesis is that beaver dams increase the variety of plant species along streams. Choice A supports it directly by comparing stream sections with and without dams and finding more plant species where dams exist. Choices B, C, and D concern when beavers build dams, how large dams are, and what beavers eat, none of which shows an effect on plant variety.',
  KEEP('RW-COE-191'),
  choices=[K('RW-COE-191', 'A'), 'Beavers build and repair most of their dams in autumn, before the streams begin to freeze.',
           'Beaver dams can be several meters long and can raise the water level of a stream considerably.',
           'Beavers eat the bark of several tree species, especially aspen, willow, and cottonwood.'])
X('RW-COE-196', 'Mosses lack roots and absorb water directly through their leaves.', '',
  'The hypothesis is that the moss grows faster in shade than in direct sunlight. Choice D tests that directly by comparing identical samples grown in shaded and sunny plots. Choices A and C concern cold tolerance and drying out, and choice B describes where the moss is commonly found, which does not measure growth rate.',
  KEEP('RW-COE-196'),
  choices=['The moss can survive temperatures well below freezing and resumes growing when spring arrives.',
           'The moss is commonly found on the north side of trees, where it receives less direct sunlight.',
           'The moss turns brown when it dries out but becomes green again within hours after rain.',
           K('RW-COE-196', 'D')])
X('RW-CTC-077', '', '',
  'Text 2 points out that Poe’s Dupin, created in 1841, "established many of the conventions later associated with Holmes." The historians would therefore note that Holmes followed a model an earlier detective had already set, as in choice C. Choice A disputes Holmes’s brilliance, which Text 2 does not do. Choice B reverses the chronology. Choice D contradicts Text 2’s point that Dupin came first.',
  {'A': 'Text 2 does not question Holmes’s brilliance; it questions whether Holmes originated the model.', 'B': 'Poe wrote decades before Conan Doyle, so he could not have borrowed from him.', 'D': 'Text 2 says Dupin appeared earlier, in 1841.'},
  choices=['By suggesting that Holmes is less brilliant than the detectives who appeared in earlier fiction',
           'By claiming that Poe based Dupin on Holmes after reading Conan Doyle’s early stories',
           'By noting that Holmes followed a model already established by an earlier fictional detective',
           'By arguing that Holmes was the first fictional detective to rely on careful observation'])

X('RW-FSS-002', '', 'The trees are meant to shade sidewalks and lower summer temperatures in the city’s hottest neighborhoods.',
  'The phrase "Last summer" places the approval in the past, so the simple past "approved" (choice A) is correct. "Approves" is present, "will approve" is future, and "is approving" is present progressive; none fits an action completed last summer.', KEEP('RW-FSS-002'))
X('RW-FSS-004', '', 'Biologists count the birds there to estimate how the population is changing from year to year.',
  'The subject is "The flock," a singular collective noun; "of migratory sandpipers" describes it. A singular subject needs a singular verb, and "each autumn" calls for the simple present, so "flies" (choice A) is correct. "Fly," "are flying," and "have flown" are plural forms that agree with "sandpipers" rather than with the subject.',
  {'B': '"Fly" agrees with "sandpipers," but the subject, "The flock," is singular.', 'C': '"Are flying" is plural, but the subject, "The flock," is singular.', 'D': '"Have flown" is plural, but the subject, "The flock," is singular.'})
X('RW-FSS-005', 'Botanists spent three summers cataloging the plants of the remote river valley.', '',
  'The subject is "Each," which is singular; "of the botanical specimens collected during the survey" describes it. A singular subject needs a singular verb, so "was" (choice B) is correct. "Were," "are," and "have been" are plural forms that agree with "specimens" rather than with the subject.',
  {'A': '"Were" agrees with "specimens," but the subject, "Each," is singular.', 'C': '"Are" is plural and present tense, but the subject is singular and the survey is in the past.', 'D': '"Have been" is plural, but the subject, "Each," is singular.'})
X('RW-FSS-006', 'A signal failure near the city had delayed every train on the line that morning.', '',
  '"By the time the train arrived" sets up a past moment, and the passengers’ waiting began before that moment and continued up to it. That calls for the past perfect progressive, "had been waiting" (choice D). "Wait" is present, "will wait" is future, and "are waiting" is present progressive; none fits a past event that came before another past event.',
  {'A': '"Wait" is present tense, but the sentence describes the past.', 'B': '"Will wait" is future tense, but the train had already arrived.', 'C': '"Are waiting" is present progressive, but the sentence describes the past.'})
X('RW-FSS-018', '', 'The area, near a chain of underwater mountains, appears to attract whales because cold currents bring abundant krill to the surface.',
  'The opening phrase, "Having studied the migration patterns of humpback whales for more than a decade," describes a person who did the studying, so that person must come right after the comma. Only choice A places "marine biologist Nadia Osei" there. Choices B and D make the feeding ground or "the identification" the one that studied the whales, and choice C makes Osei’s research the one that did.', KEEP('RW-FSS-018'))
X('RW-FSS-059', '', '',
  'The phrase "In 1953" places the event at a specific time in the past, so the simple past "reached" (choice D) is correct. "Reach" is present tense, "will reach" is future tense, and "have reached" (present perfect) is not used with a specific past date such as 1953.', KEEP('RW-FSS-059'))
X('RW-FSS-061', '', 'His research showed that nearly the entire eastern population of monarchs winters in just a few mountain forests.',
  'The opening phrase, "Having studied the migration routes of monarch butterflies for decades," describes a person who did the studying, so that person must come right after the comma. Only choice D places "entomologist Lincoln Brower" there. Choices A, B, and C make the forests or "protection" the ones that studied the butterflies.', KEEP('RW-FSS-061'))
X('RW-FSS-062', '', '',
  'The subject, "The Voyager 1 spacecraft," needs a main verb, and the phrases between the commas describe it. Only "still sends" (choice D) is a finite verb that can serve as the main verb of the sentence. "Having still sent," "to still send," and "still sending" are nonfinite forms, which would leave the sentence without a main verb.',
  {'A': '"Having still sent" is a nonfinite form, so the sentence would have no main verb.', 'B': '"To still send" is an infinitive, so the sentence would have no main verb.', 'C': '"Still sending" is a participle, so the sentence would have no main verb.'})
X('RW-FSS-063', '', 'Johnson’s calculations were later checked against early electronic computers, and her results proved more reliable.',
  'The blank begins a phrase that describes a result of Johnson’s calculations. A participial phrase ("helping make him…") attached after the comma does this correctly, as in choice D. "And helping" (choice A) is not parallel with "calculated," "she helped" (choice B) creates a comma splice, and "helped" (choice C) without a subject or conjunction is ungrammatical.', KEEP('RW-FSS-063'))
X('RW-FSS-064', '', '',
  'The subject is "The number," which is singular; "of languages spoken in Papua New Guinea" describes it. A singular subject needs a singular verb, so "is" (choice B) is correct. "Were," "have been," and "are" are plural forms that agree with "languages" rather than with the subject.',
  {'A': '"Were" is plural and past tense, but the subject, "The number," is singular and the sentence is in the present.', 'C': '"Have been" is plural, but the subject, "The number," is singular.', 'D': '"Are" agrees with "languages," but the subject, "The number," is singular.'})
X('RW-FSS-065', '', '',
  'The pronoun refers to "Each," which is singular, and each Brontë sister is a woman, so the singular possessive "her" (choice B) is correct. "Its" is not used for people, "their" is plural, and "they’re" is a contraction of "they are."', KEEP('RW-FSS-065'))
X('RW-FSS-066', 'For generations, people on the nearby island had told stories of a Spanish galleon that sank in a storm.', '',
  '"By the time archaeologists located the shipwreck in 2005" sets up a past moment, and the divers’ collecting began earlier and continued up to it. That calls for the past perfect progressive, "had been collecting" (choice C). "Will have collected" is future perfect, "are collecting" is present progressive, and "collect" is present tense; none fits.', KEEP('RW-FSS-066'))
X('RW-FSS-067', '', 'Her work influenced generations of writers who wanted to show how language can shape what readers notice.',
  'The opening phrase, "Known for her experimental use of language," describes a person, so the person must come right after the comma. Only choice B places "Gertrude Stein" there. Choices A and D make her poems or words the ones known for her use of language, and choice C makes "Gertrude Stein’s poems and novels" the subject.', KEEP('RW-FSS-067'))
X('RW-FSS-069', '', 'Their findings suggest that some reefs can rebound within a decade if water temperatures stay stable.',
  'The research belongs to "The two" biologists, so the blank needs a plural possessive noun: "biologists’" (choice B). "Biologist’s" is singular possessive, which conflicts with "two." "Biologists" shows no possession, and "biologists’s" is not standard.', KEEP('RW-FSS-069'))
X('RW-FSS-071', '', '',
  'The subject is "The ruins," which is plural; "of Great Zimbabwe" and the appositive about the medieval city describe it. A plural subject needs a plural verb, so "are among" (choice C) is correct. "Was," "is," and "has been" are singular forms that agree with "city" rather than with the subject.',
  {'A': '"Was" is singular, but the subject, "The ruins," is plural.', 'B': '"Is" agrees with "city," but the subject, "The ruins," is plural.', 'D': '"Has been" is singular, but the subject, "The ruins," is plural.'})
X('RW-FSS-072', '', '',
  'The subject is "Each," which is singular; "of the paintings in the exhibition" and the clause about the exhibition describe it. A singular subject needs a singular verb, so "is" (choice C) is correct. "Were," "have been," and "are" are plural forms that agree with "paintings" or "artists" rather than with the subject.', KEEP('RW-FSS-072'))
X('RW-FSS-073', '', 'In the studies, participants who slept after learning a task remembered it better than those who stayed awake.',
  'The subject is "A series," which is singular; "of experiments conducted at several universities" describes it. A singular subject needs a singular verb, so "suggests" (choice C) is correct. "Have suggested," "are suggesting," and "suggest" are plural forms that agree with "experiments" or "universities" rather than with the subject.', KEEP('RW-FSS-073'))
X('RW-FSS-074', 'Scientists think that turtles navigate across thousands of kilometers of ocean partly by sensing Earth’s magnetic field.', '',
  'The pronoun refers to "Sea turtles," a plural noun, so the plural pronoun "they" (choice A) is correct. "It" and "she" are singular, and "one" does not refer back to a plural noun.',
  {'B': '"It" is singular, but it refers to "Sea turtles," which is plural.', 'C': '"One" does not refer back to the plural "Sea turtles."', 'D': '"She" is singular, but it refers to "Sea turtles," which is plural.'})
