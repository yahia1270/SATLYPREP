# Batch 13-09: second pass (Central Ideas, Command of Evidence). One or two distractors lengthened further.
P = {}
W = 'Answer-length cue: the key was much longer than every other choice. Distractors lengthened to match, each still embodying the same misreading.'
def C(code, **ch):
    assert CUR[code]['correctChoice'] not in ch, code
    P[code] = {**{'choice' + L: v for L, v in ch.items()}, '_why': W}

C('RW-CID-050', D='Scientists have now determined that the only purpose of sleep is to remove waste that builds up in the brain during the day.',
  B='Sleep causes the brain itself to shrink by about 60 percent, which makes room for waste to be flushed away more easily.')
C('RW-CID-051', B='Despite its heavy investments in hillside neighborhoods, Medellín remains one of the most dangerous cities in the world today.',
  C='Cable cars, libraries, and other new infrastructure were the single cause of the sharp decline in violent crime in Medellín.')
C('RW-CID-052', D='The narrator remembers her childhood as unhappy from the very start, long before she reached the age of six.',
  A='The narrator learned the skill of carpentry from her father, a skilled carpenter, when she was a young child.')
C('RW-CID-053', C='Scientists have stopped studying fossils of early humans because the recent evidence conflicts too much to interpret.',
  A='Homo floresiensis, a species found in Indonesia, was the direct ancestor of modern humans, replacing all earlier species.')
C('RW-CID-055', D='The Inca had no way of recording information, so they relied only on memory to run their vast empire.')
C('RW-CID-056', A='Portland’s waterfront park caused severe traffic problems in the city that continue today, as critics had predicted in the 1970s.',
  D='Tom McCall designed the six-lane highway that once ran along Portland’s downtown waterfront before it was replaced by a park.')
C('RW-CID-057', B='The Chicago Symphony Orchestra discovered Price’s lost manuscripts in an abandoned house in 2009, decades after her death.')
C('RW-CID-060', B='Every country could easily adopt Iceland’s energy model by building more geothermal plants, whatever its geology.')
C('RW-CID-062', B='Rounding numbers to fewer decimal places has no effect on the results of computer simulations, even over long periods of time.',
  A='Lorenz’s computer made a serious error in 1961 that invalidated his research on weather models and ended the project.')
C('RW-CID-063', A='Della has saved a large amount of money to buy Christmas presents for her family this year.')
C('RW-CID-065', B='Venice’s wooden piles have rotted away over the centuries and have been replaced with steel foundations.')
C('RW-CID-067', D='Humpback whales in the North Pacific do not sing at all, unlike the humpback whales in the South Pacific.')
C('RW-CID-070', A='The machines described in the text increase air pollution in Delhi during the harvest season.')
C('RW-CID-079', D='The Amazon receives all of its rain from moisture that blows in from the Atlantic Ocean, not from its own trees.')
C('RW-CID-082', D='The Montgomery bus boycott lasted only one day, as organizers had planned when it began in December 1955.')
C('RW-CID-087', D='Planners and residents agree that removing urban highways carries no risks for anyone living nearby.')
C('RW-CID-098', A='Japanese macaques live only in mountain valleys of central Japan that have natural hot springs.')
C('RW-CID-105', C='The Olmec people carved stone heads of every member of their society, not just their rulers or gods.')
C('RW-CID-106', C='Mrs. Lin is worried about the rising price of the oranges she buys at the market.')
C('M2026PRW-M2-008', C='Experiments that use food rewards give researchers more accurate results about animal intelligence than experiments that use other rewards.')
C('RW-COE-037', A='Clam shells were found in every layer of the settlement’s refuse heaps, from the oldest layers to the most recent, in similar sizes and quantities throughout.')
C('RW-COE-039', C='The manuscript includes an illustration of the founder of the monastery traditionally credited with producing it, painted in the style used in that monastery’s workshop.')
C('RW-COE-051', B='Wind and solar rose from 1% to 21% of electricity generation between 2005 and 2023, overtaking coal’s share of 18% in the most recent year shown, while natural gas rose from 20% to 38%.')
C('RW-COE-053', A='City foxes ate a wider variety of foods than rural foxes did, including discarded human food found near houses, restaurants, and other places frequented by people.')
C('RW-COE-059', A='Region 2’s share of households with internet access more than doubled between 2010 and 2020, rising from 35% in 2010 to 58% in 2015 and to 79% in 2020.')
C('RW-COE-062', A='Adults aged 50-64 had the highest volunteering rate of any age group in 2005, at 33%, though their rate then fell to 30% in 2015 and 27% in 2025.')
C('RW-COE-067', A='nesting pairs on the island with rats declined steadily over the whole period, from 410 in 2008 to 350 in 2012, 300 in 2016, and 270 in 2020.')
C('RW-COE-068', C='Water droplets were observed forming on the beetles’ backs during foggy mornings in the desert where they live.')
C('RW-COE-071', D='Wild barley still grows in large quantities near the site today, in the same kinds of soil that the ancient farmers would have used.')
C('RW-COE-073', B='The expedition took place in a region with a harsh climate, where several other travelers of the period had also suffered serious hardships.')
C('RW-COE-074', A='Both the protected zone and the fished zone lost coral cover between 2014 and 2017, when the bleaching event struck the reef, falling to 25% and 24%.')
C('RW-COE-076', A='people aged 15-24 spent more time reading digital books, 1.8 hours per week, than people in any other age group did, and more than they spent on print books.')
C('RW-COE-077', C='Bilingual children knew more words in total across both of their languages than monolingual children of the same age knew in their one language.')
