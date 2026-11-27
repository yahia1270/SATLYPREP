# Batch 10-01: elementary Boundaries items rewritten at SAT level (academic context, 30-60 words,
# full explanation of the rule and of each distractor).
P = {}
W = 'Elementary-level item (one short everyday sentence) rewritten at Digital SAT level with a full explanation and specific hints.'
def S(code, passage, choices, key, body, hints, evidence=None):
    rwset(CUR, P, code, passage, choices, key, body, hints, evidence=evidence, why=W)
RUNON = 'Without punctuation, the two independent clauses run together, creating a run-on sentence.'
SPLICE = 'A comma alone cannot join two independent clauses; that creates a comma splice.'

S('RW-BND-008',
  'Founded in 1895, the Carnegie Library of Pittsburgh was among the first public libraries in the United States to let patrons browse open shelves instead of requesting books from a clerk. Its main branch now closes at ______ its digital archive of historic photographs remains available online at all hours.',
  ['six', 'six, but', 'six,', 'six but,'], 'B',
  'The sentence contains two independent clauses: "Its main branch now closes at six" and "its digital archive … remains available online at all hours." When a coordinating conjunction such as "but" joins two independent clauses, a comma goes before the conjunction. Choice B does exactly that. Choice A has no punctuation and no conjunction, so the clauses run together. Choice C uses only a comma, which creates a comma splice. Choice D puts the comma after "but" instead of before it.',
  {'A': RUNON, 'C': SPLICE, 'D': 'The comma belongs before the conjunction "but," not after it.'})
S('RW-BND-009',
  'The marine biologist who led the survey, Dr. Amara ______ spent three summers attaching satellite tags to leatherback turtles off the coast of Trinidad to learn where the animals travel between nesting seasons.',
  ['Osei', 'Osei,', 'Osei;', 'Osei:'], 'B',
  'The name "Dr. Amara Osei" is an appositive: it renames "the marine biologist who led the survey." The appositive opens with a comma after "survey," so it must close with a matching comma before the verb "spent." Choice B supplies that closing comma. Choice A leaves the appositive open. Choices C and D place a semicolon or a colon between the subject and its verb, which is never correct.',
  {'A': 'The appositive opens with a comma after "survey," so it needs a matching comma to close it.', 'C': 'A semicolon cannot separate the subject ("The marine biologist") from its verb ("spent").', 'D': 'A colon cannot separate the subject from its verb.'})
S('RW-BND-010',
  'Timed-entry tickets for the Rijksmuseum’s Vermeer exhibition sold out within days of going on sale in ______ thousands of people who could not attend watched a livestreamed tour that the museum produced instead.',
  ['2023', '2023 so,', '2023,', '2023, so'], 'D',
  'The blank sits between two independent clauses: "Timed-entry tickets … sold out within days of going on sale in 2023" and "thousands of people … watched a livestreamed tour." A comma followed by the coordinating conjunction "so" correctly joins them, as in choice D. Choice A runs the clauses together. Choice C joins them with only a comma. Choice B places the comma after "so" instead of before it.',
  {'A': RUNON, 'B': 'The comma belongs before the conjunction "so," not after it.', 'C': SPLICE})
S('RW-BND-011',
  'When six British colonies federated in 1901, Sydney and Melbourne each wanted to be the seat of the new national government. The capital of ______ Canberra, was eventually built on a site between the two rivals, and Parliament first met there in 1927.',
  ['Australia;', 'Australia:', 'Australia,', 'Australia'], 'C',
  'In the second sentence, "Canberra" is an appositive that renames "The capital of Australia." The appositive closes with a comma after "Canberra," so it must open with a matching comma after "Australia," as in choice C. Choices A and B use a semicolon or a colon, neither of which can set off an appositive inside a subject. Choice D leaves out the opening comma, so the commas around "Canberra" no longer match.',
  {'A': 'A semicolon cannot introduce an appositive, and it would split the subject from its verb.', 'B': 'A colon cannot be used to open an appositive in the middle of a subject.', 'D': 'The comma after "Canberra" needs a matching comma before it to set off the appositive.'})
S('RW-BND-012',
  'Heavy rain fell on the Andean highlands for most of ______ the team of archaeologists postponed its excavation of the Inca storehouses near Cusco until the muddy terraces had dried.',
  ['February,', 'February, so', 'February', 'February so,'], 'B',
  'Both "Heavy rain fell on the Andean highlands for most of February" and "the team of archaeologists postponed its excavation" are independent clauses, and the second states a result of the first. A comma plus "so" joins them correctly, as in choice B. Choice A uses a comma alone (a comma splice), choice C uses no punctuation (a run-on), and choice D misplaces the comma after "so."',
  {'A': SPLICE, 'C': RUNON, 'D': 'The comma belongs before "so," not after it.'})
S('RW-BND-013',
  'To learn what the endangered Hawaiian crow ate before it disappeared from the wild, researchers examined droppings that field biologists had collected in the 1990s. They found seeds, ______ and insect larvae in nearly every sample.',
  ['berries:', 'berries,', 'berries;', 'berries'], 'B',
  'The blank comes in the middle of a simple series of three nouns: "seeds, berries, and insect larvae." Items in a series are separated by commas, so choice B is correct. A colon (choice A) introduces a list; it cannot separate items within one. A semicolon (choice C) separates list items only when the items themselves contain commas, which these do not. Choice D omits the comma that separates the second item from the third.',
  {'A': 'A colon can introduce a list, but it cannot separate items within the list.', 'C': 'Semicolons separate list items only when the items already contain commas.', 'D': 'The items in the series need a comma between them.'})
S('RW-BND-014',
  'During the unusually cold winter of 1895, the harbor at Chicago froze ______ cargo ships carrying grain and lumber were unable to reach the city’s docks for nearly three weeks.',
  ['solid', 'solid, so', 'solid so,', 'solid,'], 'B',
  'The sentence joins two independent clauses: "the harbor at Chicago froze solid" and "cargo ships … were unable to reach the city’s docks." The second is a result of the first, and a comma followed by "so" correctly joins them (choice B). Choice A runs the clauses together, choice D uses only a comma, and choice C places the comma after "so."',
  {'A': RUNON, 'C': 'The comma belongs before "so," not after it.', 'D': SPLICE})
S('RW-BND-015',
  'Ada Lovelace’s longtime collaborator, the mathematician Charles ______ designed a mechanical calculating engine in the 1830s that, for lack of funding, he never finished building.',
  ['Babbage;', 'Babbage', 'Babbage,', 'Babbage:'], 'C',
  'The phrase "the mathematician Charles Babbage" is an appositive renaming "Ada Lovelace’s longtime collaborator." It opens with a comma after "collaborator," so it must close with a comma before the verb "designed," as in choice C. Choice B leaves the appositive unclosed. Choices A and D put a semicolon or a colon between the subject and its verb, which is never correct.',
  {'A': 'A semicolon cannot separate the subject from its verb, "designed."', 'B': 'The appositive opens with a comma after "collaborator," so it needs a closing comma.', 'D': 'A colon cannot separate the subject from its verb.'})
S('RW-BND-016',
  'The student team designing a lightweight solar car hoped to test its newest prototype in the university’s wind ______ the facility was closed for repairs until late April.',
  ['tunnel, but', 'tunnel,', 'tunnel', 'tunnel but,'], 'A',
  'The blank separates two independent clauses: "The student team … hoped to test its newest prototype in the university’s wind tunnel" and "the facility was closed for repairs until late April." The second clause contrasts with the first, and a comma followed by "but" joins them correctly (choice A). Choice B is a comma splice, choice C is a run-on, and choice D puts the comma after "but."',
  {'B': SPLICE, 'C': RUNON, 'D': 'The comma belongs before "but," not after it.'})
S('RW-BND-017',
  'Clay tablets from the Mesopotamian city of Ur record harvests, ______ and payments of wool, giving historians an unusually detailed picture of the city’s economy around 2000 BCE.',
  ['taxes:', 'taxes,', 'taxes', 'taxes;'], 'B',
  'The tablets record a simple series of three items: "harvests, taxes, and payments of wool." A comma separates the items in such a series, so choice B is correct. A colon (choice A) can introduce a list but cannot separate its items. Choice C omits the comma between the second and third items. A semicolon (choice D) is used between list items only when the items themselves contain commas.',
  {'A': 'A colon can introduce a list, but it cannot separate items within the list.', 'C': 'The items in the series need a comma between them.', 'D': 'Semicolons separate list items only when the items already contain commas.'})
S('RW-BND-018',
  'The city’s new express bus route cut the trip from the university to the regional hospital to fifteen ______ ridership on the line doubled within its first year of service.',
  ['minutes, and', 'minutes', 'minutes and,', 'minutes,'], 'A',
  'Two independent clauses meet at the blank: "The city’s new express bus route cut the trip … to fifteen minutes" and "ridership on the line doubled within its first year of service." A comma followed by "and" joins them correctly, as in choice A. Choice B is a run-on, choice D is a comma splice, and choice C places the comma after "and" instead of before it.',
  {'B': RUNON, 'C': 'The comma belongs before "and," not after it.', 'D': SPLICE})
S('RW-BND-019',
  'Kyoto, the former imperial capital of ______ still contains roughly 1,600 Buddhist temples, many of which survived the twentieth century largely because of the city’s cultural importance.',
  ['Japan,', 'Japan;', 'Japan', 'Japan:'], 'A',
  'The phrase "the former imperial capital of Japan" is an appositive renaming the subject, "Kyoto." It opens with a comma after "Kyoto," so it must close with a comma before the verb "contains," as in choice A. Choice C leaves the appositive unclosed, and choices B and D place a semicolon or a colon between the subject and its verb.',
  {'B': 'A semicolon cannot separate the subject, "Kyoto," from its verb, "contains."', 'C': 'The appositive opens with a comma after "Kyoto," so it needs a matching closing comma.', 'D': 'A colon cannot separate the subject from its verb.'})
