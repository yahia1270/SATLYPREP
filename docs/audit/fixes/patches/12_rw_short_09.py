# Batch 12-09: Form/Structure/Sense items whose passages were under 20 words (hints were already specific and are kept).
P = {}
def X(code, pre, post, body, **kw):
    hints = {L: CUR[code]['hint' + L] for L in 'ABCD' if L != CUR[code]['correctChoice']}
    rwext(CUR, P, code, pre, post, body, hints, **kw)
def KC(c): return CUR[c]['choice' + CUR[c]['correctChoice']]
def k(c): return CUR[c]['correctChoice']
def modifier(c, phrase, doer):
    return (f'The opening phrase, "{phrase}," describes {doer}, so {doer} must come immediately after the comma. Only choice {k(c)} places {doer} there. '
            'Each other choice puts something else right after the phrase, so the sentence illogically says that thing is what the phrase describes.')

X('RW-FSS-153', '', 'The service eventually became the model for air ambulance programs in other remote regions.',
  modifier('RW-FSS-153', 'Originally designed to carry mail between remote towns', '"the small planes"'))
X('RW-FSS-154', 'The lake had begun turning green each summer as algae spread across its surface.', '',
  'After "several," the sentence needs a plain plural noun, and nothing belongs to the samples, so no apostrophe is needed. "Samples" (choice B) is correct. "Sample’s" and "samples’" are possessive forms, and "sample" is singular, which does not fit "several."')
X('RW-FSS-156', 'The museum’s new exhibition brings together forty landscapes by nineteenth-century Hudson River School painters.', '',
  'The subject is "Every one," which is singular; "of the paintings in the exhibition" describes it. A singular subject needs a singular verb, so "is" (choice B) is correct. "Are," "were," and "have been" are plural forms that agree with "paintings" rather than with the subject.')
X('RW-FSS-159', '', 'He photographed several of the creatures before the incoming tide covered the pools again.',
  modifier('RW-FSS-159', 'Walking along the beach at sunrise', '"Mateo"'))
X('RW-FSS-160', 'Inspectors examined the nearly century-old bridge before the city decided whether to replace it.', '',
  'The subject is the whole noun clause "What the engineers found most surprising," which is treated as singular, and the sentence describes the past. The singular past-tense verb "was" (choice D) is correct. "Were," "have been," and "are" are plural forms.')
X('RW-FSS-161', 'The small bakery on the corner has supplied bread to the neighborhood for more than forty years.', '',
  'The subject is "the baker," which is singular, and "Every morning" describes a habitual present action. The singular present-tense verb "arrives" (choice A) is correct. "Arrive" is plural, "arrived" is past tense, and "arriving" cannot serve as the main verb.')
X('RW-FSS-163', '', 'The change has eliminated thousands of disposable trays and plastic utensils each month.',
  'The subject, "the school cafeteria," needs a main verb, and "last year" places the action in the past. "Introduced" (choice C) is the only finite verb among the choices. "Introducing," "to introduce," and "having introduced" are nonfinite forms that cannot serve as the main verb.')
X('RW-FSS-166', '', 'This ability allows them to spend much of the day lying motionless in caves and crevices.',
  'The opening phrase compares "most sharks" with something else, so the thing compared must be another kind of shark. Only choice A places "nurse sharks" right after the phrase. Choices B, C, and D compare most sharks with the gills of nurse sharks, with an activity, or with water, which are illogical comparisons.')
X('RW-FSS-167', '', 'The grain allowed researchers to determine which crops the village had stored.',
  'After "dozens of," the sentence needs a plain plural noun, and nothing belongs to the pots, so no apostrophe is needed. "Clay pots" (choice C) is correct. "Clay pot’s" and "clay pots’" are possessive forms, and "clay pot" is singular, which does not fit "dozens of."')
X('RW-FSS-171', 'The natural history museum had spent two years building life-size models of creatures from the Cretaceous period.', '',
  'The exhibit belongs to one museum ("The natural history museum"), so the blank needs the singular possessive "museum’s" (choice D). "Museums" and "museum" show no possession, and "museums’" is a plural possessive, which conflicts with there being one museum.')
X('RW-FSS-172', 'The limestone cave has narrow passages and low ceilings, and parts of its floor are slippery.', '',
  'The pronoun refers to "visitors," a plural noun in the third person, so the plural pronoun "they" (choice A) is correct. "He" is singular, "it" refers to a thing, and "you" shifts from the third person to the second person.')
X('RW-FSS-174', '', 'City officials credit the growth partly to a network of public charging stations installed across downtown.',
  'The phrase "Since 2010" describes a period that began in the past and continues to the present, which calls for the present perfect, "has grown" (choice A). "Grew" does not express change continuing up to now, "grows" is present tense, and "will grow" refers to the future.')
X('RW-FSS-175', '', 'Her eerie, otherworldly sound was produced entirely without conventional musical instruments.',
  modifier('RW-FSS-175', 'A pioneer of electronic music', '"Delia Derbyshire"'))
X('RW-FSS-176', 'The class had been studying the planets for a month in preparation for the trip.', '',
  'Two subjects joined by "Both … and" form a plural subject, which takes a plural verb. "Are" (choice C) is plural. "Is," "was," and "has been" are all singular.')
X('RW-FSS-178', 'The panel had been asked to choose between two proposals for the city’s new waterfront park.', '',
  'The pronoun refers to "The committee members," a plural noun, and it must serve as the subject of "submitted." The plural subject pronoun "they" (choice D) is correct. "It" would fit "the committee," not the members, "he or she" is singular, and "its" is possessive rather than a subject pronoun.')
X('RW-FSS-181', 'The novel retells an ancient Greek myth from the point of view of a minor character.', '',
  'In a sentence beginning with "There," the subject follows the verb. The subject is "a surprising number of similarities," and "a number of" means "many," so it takes a plural verb: "are" (choice A). "Is," "was," and "has been" are singular.')
X('RW-FSS-182', '', 'Its leaves are now sold at farmers’ markets and appear on the menus of many restaurants.',
  modifier('RW-FSS-182', 'Once considered a weed', '"purslane"'))
X('RW-FSS-183', '', 'Organizers close the streets along the route for most of the day so that runners have room to pass.',
  'The relative clause beginning with "which" needs a finite verb, and the main clause is in the present tense ("attracts"). "Winds" (choice A) is a finite present-tense verb. "Winding," "to wind," and "having wound" are nonfinite forms that cannot complete the clause.')
X('RW-FSS-184', '', 'They plan to perform pieces in five languages, including two written by local composers.',
  'The subject is "The members," which is plural; "of the school choir" describes it. "Since January" calls for the present perfect, so the plural form "have been" (choice D) is correct. "Has been" agrees with "choir" rather than with "members," and "was" and "is" are singular and do not fit "since January."')
X('RW-FSS-185', 'Researchers wanted to know whether a new tutoring program helped students who had fallen behind in math.', '',
  'The blank is the object of "tracked," and "of more than two hundred students" already shows whose progress it is. The plain noun "progress" (choice D) is correct. "Progress’s" and "progress’" are unnecessary possessive forms, and "progresses" is not used as a plural noun in this sense.')
