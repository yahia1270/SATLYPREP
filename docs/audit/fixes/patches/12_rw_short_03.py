# Batch 12-03: short-passage / thin-explanation Boundaries items.
P = {}
def X(code, pre, post, body, hints, **kw): rwext(CUR, P, code, pre, post, body, hints, **kw)
RUNON = 'Without punctuation, the two independent clauses run together, creating a run-on sentence.'
SPLICE = 'A comma alone cannot join two independent clauses; that creates a comma splice.'
ANDC = 'A comma does not follow the conjunction "and"; the comma, if used, goes before it.'
SUBJ = lambda mark: f'A {mark} cannot separate the subject from its verb.'
def semi(c1, c2, k):
    return f'Two independent clauses meet at the blank: "{c1}" and "{c2}." A semicolon can join two closely related independent clauses, so choice {k} is correct. A comma alone creates a comma splice, no punctuation creates a run-on sentence, and a comma after "and" is misplaced.'
def interrupt(subj, verb, k):
    return f'The phrase between the subject, "{subj}," and its verb, "{verb}," is set off by an opening comma, so it must close with a matching comma, as in choice {k}. A semicolon or a colon cannot separate a subject from its verb, a dash does not match an opening comma, and leaving out the comma leaves the phrase unclosed.'
def adv(c1, word, k):
    return f'Two independent clauses are joined here, and the second begins with the transition "{word}." When a transition like this starts the second clause, a semicolon goes before it and a comma after it, as in choice {k}. Commas alone create a comma splice, no punctuation creates a run-on, and leaving out the comma after "{word}" is also incorrect.'
def colon(what, k):
    return f'The words before the blank form a complete independent clause that announces {what}, and the words after it supply it. A colon introduces such a list or explanation, so choice {k} is correct. A semicolon needs an independent clause on both sides, a comma cannot introduce the list or explanation here, and no punctuation runs the two parts together.'
def intro(k):
    return f'The sentence opens with an introductory phrase, and a comma separates such a phrase from the main clause that follows, as in choice {k}. A colon or a semicolon must follow an independent clause, not an introductory phrase, and leaving out the comma runs the phrase into the main clause.'

X('RW-BND-101', '', 'Over three days, they performed in a single open-air venue overlooking the harbor.',
  'The list contains three items, and each already contains a comma ("Dakar, Senegal"). When list items contain commas, the items are separated by semicolons, as the text does after "Senegal." So the first item should read "Havana, Cuba;" (choice C). Choice A uses a semicolon between city and country, choice B uses a comma between items, which makes the list unclear, and choice D leaves out the comma between city and country.',
  {'A': 'Within an item, the city and country are separated by a comma, not a semicolon.', 'B': 'Because the items contain commas, the items themselves must be separated by semicolons.', 'D': 'A comma is needed between the city and the country.'})
X('RW-BND-103', '', '', intro('D'), {'A': 'A colon must follow an independent clause, not an introductory phrase.', 'B': 'A comma is needed to separate the introductory phrase from the main clause.', 'C': 'A semicolon must follow an independent clause, not an introductory phrase.'})
X('RW-BND-104', 'The author’s first manuscript, a quiet story about a family of farmers, was considered too slow for modern readers.', '',
  adv('The novel was rejected by more than a dozen publishers', 'nevertheless', 'C'),
  {'A': 'A comma must follow "nevertheless" when it begins the second clause.', 'B': RUNON, 'D': 'Commas alone around "nevertheless" cannot join two independent clauses; that is a comma splice.'})
X('RW-BND-105', '', 'The scale assigned each earthquake a single number based on the size of the waves recorded by a seismograph.',
  'The name "Charles Richter" identifies which seismologist is meant; without it, the sentence would not say who developed the scale. Information that is essential in this way is not set off with commas, so choice C is correct. Choice A puts a comma between the subject and its verb, choice B sets off the essential name with commas, and choice D splits the name with a comma.',
  {'A': 'A comma after the name would separate the subject from its verb, "developed."', 'B': 'The name is essential to identify the seismologist, so it should not be set off with commas.', 'D': 'A comma cannot split a person’s first and last names.'})
X('RW-BND-106', 'The crusty patches of color that cover rocks and tree trunks around the world are easy to mistake for plants.', '',
  'After the blank comes an explanation of what kind of partnership a lichen is. A dash can introduce such an explanation, so choice C is correct. A semicolon (choice A) needs an independent clause after it, but "a fungus living together…" is a noun phrase. Adding "that" (choice B) produces an ungrammatical sentence, and a period (choice D) would leave the explanation as a fragment.',
  {'A': 'A semicolon needs an independent clause after it, but what follows is a noun phrase.', 'B': '"Partnerships that a fungus living together…" is ungrammatical.', 'D': 'A period would leave "A fungus living together with an alga…" as a fragment.'})
X('RW-BND-107', '', '', semi('people stored ice cut from frozen lakes in insulated buildings', 'some of these icehouses kept ice frozen well into summer', 'C'),
  {'A': ANDC, 'B': SPLICE, 'D': RUNON})
X('RW-BND-111', 'In interviews spanning four decades, the novelist was asked again and again how to become a successful writer.', '',
  colon('that the advice "was always the same"', 'A') + ' Choice D adds "and," which turns the advice into a separate idea.',
  {'B': 'Without punctuation, the list of advice runs into the clause that introduces it.', 'C': 'A comma cannot introduce a list after a complete independent clause.', 'D': 'Adding "and" makes the advice a separate idea instead of what "the same" advice was.'})
X('RW-BND-115', '', '', interrupt('The aye-aye', 'taps', 'C'),
  {'A': 'A phrase opened with a comma must close with a comma, not a dash.', 'B': 'The phrase opens with a comma, so it needs a matching closing comma.', 'D': SUBJ('semicolon')})
X('RW-BND-116', '', '', semi('The first email was sent in 1971 by engineer Ray Tomlinson', 'he chose the @ symbol to separate a user’s name from the name of the computer', 'D'),
  {'A': ANDC, 'B': RUNON, 'C': SPLICE})
X('RW-BND-119', '', '', semi('Some trees in the Amazon release chemicals that attract ants, which then defend the trees from leaf-eating insects', 'the ants, in turn, gain shelter and food', 'B'),
  {'A': SPLICE, 'C': ANDC, 'D': RUNON})
X('RW-BND-120', '', 'Her contribution was not widely recognized until decades after her death.',
  'The clause "whose X-ray images helped reveal the double-helix structure of DNA" adds information about Rosalind Franklin and closes with a comma after "DNA," so it must open with a comma before "whose," as in choice C. Choice B omits the opening comma, a semicolon (choice D) cannot introduce a dependent clause, and "her" (choice A) leaves the sentence ungrammatical.',
  {'A': 'Using "her" turns the clause into a fragment; the sentence needs the relative pronoun "whose."', 'B': 'The clause closes with a comma after "DNA," so it needs a matching opening comma.', 'D': 'A semicolon cannot introduce a dependent clause.'})
X('RW-BND-122', '', '', interrupt('The axolotl', 'can regrow', 'A'),
  {'B': SUBJ('semicolon'), 'C': 'The phrase opens with a comma, so it needs a matching closing comma.', 'D': 'A phrase opened with a comma must close with a comma, not a dash.'})
X('RW-BND-123', '', '', adv('The Inca built roughly 40,000 kilometers of roads across the Andes without the use of wheeled vehicles', 'instead', 'C'),
  {'A': RUNON, 'B': 'Commas alone around "instead" cannot join two independent clauses; that is a comma splice.', 'D': 'A comma must follow "instead" when it begins the second clause.'})
X('RW-BND-126', '', '', intro('B'), {'A': 'A comma is needed to separate the introductory phrase from the main clause.', 'C': 'A colon must follow an independent clause, not an introductory phrase.', 'D': 'A semicolon must follow an independent clause, not an introductory phrase.'})
X('RW-BND-129', 'Found high in the White Mountains of California, the oldest known bristlecone pines are more than 4,800 years old.', '',
  semi('The bristlecone pine grows extremely slowly', 'some trees have added only a few centimeters of girth in a century', 'D'),
  {'A': SPLICE, 'B': ANDC, 'C': RUNON})
X('RW-BND-131', 'In 1770, the Scottish explorer James Bruce set out across the Ethiopian highlands.', 'After months of travel, he reached Lake Tana, which he declared to be that source.',
  colon('that the goal "was simple"', 'A'),
  {'B': 'A comma cannot introduce the explanation of the goal after a complete independent clause.', 'C': 'Without punctuation, the explanation runs into the clause that introduces it.', 'D': 'A semicolon needs an independent clause after it, but "to find the source…" is a phrase.'})
X('RW-BND-132', '', '', adv('In 1920, the Nineteenth Amendment guaranteed women the right to vote in the United States', 'however', 'D'),
  {'A': 'Commas alone around "however" cannot join two independent clauses; that is a comma splice.', 'B': 'A comma must follow "however" when it begins the second clause.', 'C': RUNON},
  passage=CUR['RW-BND-132']['passageText'].rstrip('.') + '.')
X('RW-BND-133', '', 'Because it has no leaves, stems, or roots of its own, it lives as a parasite on tropical vines.',
  interrupt('The world’s largest flower', 'can reach', 'B'),
  {'A': SUBJ('colon'), 'C': SUBJ('semicolon'), 'D': 'The phrase opens with a comma, so it needs a matching closing comma.'})
X('RW-BND-134', 'Many caterpillars avoid being eaten by looking like something a bird would never try to eat.', '',
  'The first part is an independent clause, and "while others mimic snakes…" is a dependent clause. A comma before "while" correctly joins a dependent clause of contrast to the main clause, as in choice D. A period (choice A) would leave the "While" clause as a fragment, a semicolon (choice B) cannot join an independent clause to a dependent one, and choice C misplaces the comma after "while."',
  {'A': 'A period would leave "While others mimic snakes…" as a fragment.', 'B': 'A semicolon cannot join an independent clause to a dependent clause.', 'C': 'The comma belongs before "while," not after it.'})
X('RW-BND-135', '', '', semi('The Library of Congress … is the largest library in the world', 'its collections include books, maps, recordings, and photographs in hundreds of languages', 'A'),
  {'B': ANDC, 'C': RUNON, 'D': SPLICE})
X('RW-BND-136', '', '',
  'The clause "whose The Migration Series depicts…" adds information about Jacob Lawrence and closes with a comma after "cities," so it must open with a comma before "whose," as in choice C. Choice B omits the opening comma, a semicolon (choice D) cannot introduce a dependent clause, and "his" (choice A) leaves the sentence ungrammatical.',
  {'A': 'Using "his" leaves the sentence without a proper relative clause; it needs "whose."', 'B': 'The clause closes with a comma after "cities," so it needs a matching opening comma.', 'D': 'A semicolon cannot introduce a dependent clause.'})
X('RW-BND-137', '', '',
  'The first clause, "Komodo dragons are the largest living lizards," makes a claim, and the second clause gives details that explain it. A colon can join two independent clauses when the second explains the first, as in choice B. A comma alone (choice A) creates a comma splice, choice C places a comma after "and," and no punctuation (choice D) creates a run-on.',
  {'A': SPLICE, 'C': ANDC, 'D': RUNON})
X('RW-BND-138', '', '', interrupt('The term "serendipity"', 'refers', 'A'),
  {'B': SUBJ('semicolon'), 'C': 'The phrase opens with a comma, so it needs a matching closing comma.', 'D': SUBJ('colon')})
X('RW-BND-139', 'Held every two years, the summit focuses on how cities can prepare for extreme heat.', '',
  colon('"three fields"', 'C'),
  {'A': 'Without punctuation, the list runs into the clause that introduces it.', 'B': 'A semicolon needs an independent clause after it, but what follows is a list.', 'D': 'A comma cannot introduce a list after a complete independent clause.'})
X('RW-BND-140', '', '',
  'The semicolon already separates the two independent clauses, and "instead" introduces the second one. An introductory transition like "instead" is followed by a comma, as in choice D. A second semicolon (choice A) or a colon (choice B) does not belong after "instead," and choice C leaves out the needed comma.',
  {'A': 'The clauses are already joined by a semicolon; a second semicolon after "instead" is incorrect.', 'B': 'A colon does not belong after the transition "instead."', 'C': 'A comma is needed after the introductory transition "instead."'})
X('RW-BND-141', '', '',
  'The phrase "founder of the Green Belt Movement" is an appositive renaming Wangari Maathai. It closes with a comma after "Movement," so it must open with a comma after "Maathai," as in choice B. A colon or a semicolon (choices A and C) cannot introduce an appositive, and choice D leaves out the opening comma.',
  {'A': 'A colon cannot introduce an appositive in the middle of a sentence.', 'C': 'A semicolon cannot introduce an appositive.', 'D': 'The appositive closes with a comma, so it needs a matching opening comma.'})
X('RW-BND-143', '', 'Lovelace also predicted that such machines might one day compose music.',
  'The phrase "published in 1843" interrupts the subject, "Ada Lovelace’s notes," and its verb, "include." It closes with a comma after "1843," so it must open with a comma after "Engine," as in choice B. A semicolon (choice A) cannot introduce a phrase, a dash (choice C) does not match the closing comma, and choice D leaves out the opening comma.',
  {'A': 'A semicolon cannot introduce a phrase in the middle of a sentence.', 'C': 'A phrase that closes with a comma must open with a comma, not a dash.', 'D': 'The phrase closes with a comma, so it needs a matching opening comma.'})
X('RW-BND-144', 'Visitors to the coastal wildlife refuge are reminded that the dunes and tide pools are easily damaged.', '',
  colon('"a simple warning"', 'C') + ' Choice B adds "and," which turns the quoted warning into a separate idea.',
  {'A': 'A semicolon needs an independent clause after it, and the quotation is introduced as the content of the warning.', 'B': 'Adding "and" makes the quotation a separate idea instead of the warning itself.', 'D': 'Without punctuation, the quotation runs into the clause that introduces it.'})
X('RW-BND-145', '', '',
  'Two independent clauses meet at the blank: "Coral reefs cover less than one percent of the ocean floor" and "they support roughly a quarter of all marine species." The second contrasts with the first, and a comma followed by the conjunction "yet" correctly joins them, as in choice C. A comma alone (choice A) is a comma splice, choice B places the comma after "yet," and choice D uses no punctuation.',
  {'A': SPLICE, 'B': 'The comma belongs before "yet," not after it.', 'D': RUNON})
X('RW-BND-149', '', 'The book explores how a young girl absorbs her community’s narrow standards of beauty.',
  'The clause "who grew up in Lorain, Ohio" adds information about Toni Morrison and closes with a comma after "Ohio," so it must open with a comma before "who," as in choice C. Choice A adds a comma after "who," separating it from its verb, choice B omits the opening comma, and a semicolon (choice D) cannot introduce a relative clause.',
  {'A': 'A comma directly after "who" separates the relative pronoun from its verb, "grew."', 'B': 'The clause closes with a comma after "Ohio," so it must also open with a comma before "who."', 'D': 'A semicolon cannot introduce a relative clause.'})
