# Batch 13-07: answer-length cue (Central Ideas, Command of Evidence items). Distractors lengthened; data distractors
# restate only values present in each item's table, so every data claim stays accurate (or stays wrong in the same way).
P = {}
W = 'Answer-length cue: the key was much longer than every other choice. Distractors lengthened to match, each still embodying the same misreading.'
def C(code, **ch):
    assert CUR[code]['correctChoice'] not in ch, code
    P[code] = {**{'choice' + L: v for L, v in ch.items()}, '_why': W}

C('RW-CID-083', A='They forgot overnight how to open the box that held the reward.', B='They refused to use any of the tools that the researchers offered.', D='They built new tools from twigs and leaves they found nearby.')
C('RW-CID-084', A='Cahokia is still inhabited today, though it is much smaller than it once was.', B='Archaeologists now agree on the single reason why the people of Cahokia left the city.', C='Cahokia was a small village with no notable structures, despite its location near the river.')
C('RW-CID-086', A='Buck is relieved to escape the dangers of civilization in his former home.', B='Buck is bored by his new surroundings, which seem quiet and uneventful.', D='Buck quickly and easily adjusts to his new life on the Dyea beach.')
C('RW-CID-087', B='Highways in the 1950s and 1960s were built mainly through wealthy neighborhoods.', C='Removing urban highways always lowers property values for nearby residents.', D='Planners and residents agree that removing highways carries no risks for anyone.')
C('RW-CID-088', B='BDNF, the protein that exercise increases, decreases the size of the hippocampus.', C='Older adults cannot benefit from exercise, though younger adults can.', D='Running is the only form of exercise that has been shown to benefit the brain.')
C('RW-CID-090', A='Wheatley was born free in Boston and learned to write poetry as a child.', B='Wheatley never learned to read, so others wrote down her poems for her.', D='Wheatley’s poems were actually written by the eighteen Boston men who examined her.')
C('RW-CID-091', B='The miners were trapped only a few meters underground, close to the surface.', C='Rescuers never learned whether the trapped miners were alive or dead.', D='The miners escaped from the mine on their own after seventeen days.')
C('RW-CID-093', A='French and English inches were the same length, so Napoleon’s height was recorded correctly.', C='Napoleon was the shortest leader in French history, at about 1.69 meters tall.', D='British cartoonists measured Napoleon’s height accurately and drew him as he really was.')
C('RW-CID-095', A='Bilingual toddlers are slower than monolingual toddlers to learn their first words in either language.', C='Bilingual children eventually stop using one of their two languages as they grow older and start school.')
C('RW-CID-096', B='City planners no longer care at all how many cars a street is able to move.', C='Streets with cafés and benches are always safer than streets without them.', D='Trees are the single most important feature of a successful city street.')
C('RW-CID-098', A='Japanese macaques live only in mountain valleys that have natural hot springs.', C='Hot springs are the main source of food for Japanese macaques during winter.', D='Japanese macaques avoid water during the winter months to keep from freezing.')
C('RW-CID-099', A='Medieval peasants traveled mainly to visit religious sites such as shrines.', C='Medieval markets were held only in large towns that most peasants could not reach.', D='Historians have not yet studied the daily lives of medieval peasants in any detail.')
C('RW-CID-101', A='Doctors now recommend that people with sprained ankles avoid resting the joint at all.', C='Severe sprains heal faster than mild sprains when they are treated with early movement.', D='Studies have shown that sprained ankles cannot be treated effectively by any method.')
C('RW-CID-105', A='Olmec stone heads were most likely carved to represent the gods the Olmec worshipped.', C='The Olmec people carved stone heads of every member of their society, not just rulers.')
C('RW-CID-106', A='Mrs. Lin is expecting a guest to join her for tea every evening.', C='Mrs. Lin is worried about the rising price of the oranges she buys.', D='Mrs. Lin prefers to drink her tea alone, without any company.')

C('RW-COE-004', A='June had the least rainfall of the four months shown, with only 46 millimeters.', B='May received more than twice as much rainfall as March did, 155 millimeters compared with 64.')
C('RW-COE-009', A='Monday was the coolest of the four days shown, with a high temperature of only 18°C.', B='Tuesday’s high temperature of 22°C was 4 degrees warmer than Monday’s high of 18°C.')
C('RW-COE-034', A='although the book club, the least popular program, had only 12 attendees per session.', C='while the coding club drew 18 attendees per session and the book club drew 12.', D='and the craft workshop drew 30 attendees per session, more than the coding club did.')
C('RW-COE-051', B='Wind and solar rose from 1% to 21% of electricity generation between 2005 and 2023, overtaking coal’s share of 18% in the most recent year shown in the table.',
  C='In 2023, natural gas generated a larger share of electricity, 38%, than any other source in the table, up from 20% in 2005 and 31% in 2015.')
C('RW-COE-052', B='all three groups began the program with similar average scores, ranging only from 69 to 71 points, before any tutoring took place.',
  C='students who attended 0-5 sessions had the highest average score of the three groups before the program began, at 71 points, but not after it ended.')
C('RW-COE-055', A='Seedlings that received both mulch and weekly watering had the highest survival rate of any group in the table, at 66%.',
  B='Seedlings that received no mulch and were watered only monthly had the lowest survival rate of any group, at 31%.')
C('RW-COE-057', A='Park B had more visitors than Park A or Park C in January, with 30,000 compared with 12,000 and 5,000.',
  B='Park A had the most visitors of any of the three parks in July, with 110,000, compared with 95,000 for Park C.',
  D='Park C had more visitors than Park B in April, July, and October, with between 60,000 and 95,000 each of those months.')
C('RW-COE-059', A='Region 2’s share of households with internet access more than doubled between 2010 and 2020, rising from 35% to 79%.',
  B='Region 1 had the highest share of households with internet access in every year shown, reaching 91% by 2020.',
  D='Region 3 had the lowest share of households with internet access in every year shown, reaching only 40% by 2020.')
C('RW-COE-061', A='Bus riders had both the longest average commute, at 41 minutes, and the lowest reported satisfaction, at 5.2.',
  B='Car commuters had an average commute of 28 minutes and reported a satisfaction score of 5.9.',
  D='Walkers had the shortest average commute of any group, at 19 minutes, and reported a satisfaction score of 7.8.')
C('RW-COE-062', A='Adults aged 50-64 had the highest volunteering rate of any age group in 2005, at 33%, though it fell to 27% by 2025.',
  B='In 2025, adults aged 18-29 volunteered at a higher rate, 31%, than any other age group shown in the table.',
  C='Volunteering among adults aged 65 and older fell from 28% in 2005 to 27% in 2015 and to 25% in 2025.')
C('RW-COE-065', A='the median home price was highest in 2020, at 450,000 dollars, compared with 180,000 dollars in 2000.',
  B='median household income rose from 60,000 dollars in 2000 to 68,000 in 2010 and to 80,000 in 2020.',
  C='the median home price rose by 110,000 dollars between 2000 and 2010, from 180,000 to 290,000 dollars.')
C('RW-COE-067', A='nesting pairs on the island with rats declined steadily, from 410 in 2008 to 350 in 2012, 300 in 2016, and 270 in 2020.',
  D='the island with rats had more nesting pairs than the island where rats were later removed in both 2008 and 2012.')
C('RW-COE-069', A='Group 2 averaged the most steps on office days of any of the three groups, at 7,200, compared with 4,500 on remote days.',
  B='Group 3 averaged the most steps on remote days of any of the three groups, at 5,700 steps per day.',
  C='all three groups took fewer steps on remote days than on office days, so remote work reduced activity for every group.')
C('RW-COE-074', A='Both the protected zone and the fished zone lost coral cover between 2014 and 2017, when the bleaching event struck the reef.',
  B='The protected zone had the highest coral cover of either zone in 2014, at 42%, compared with 40% in the fished zone.',
  C='The fished zone had 27% coral cover in 2023, up from 24% in 2017 but still well below its 2014 level of 40%.')
C('RW-COE-076', A='people aged 15-24 spent more time reading digital books, 1.8 hours per week, than people in any other age group did.',
  B='people aged 25-44 spent the most time listening to audiobooks of any age group, at 2.1 hours per week.',
  D='people aged 65 and older spent the most time reading print books of any age group, at 3.6 hours per week.')

C('RW-COE-024', B='Trees planted along city streets require regular watering during their first few summers, which increases costs for cities.',
  C='Many residents surveyed said they preferred walking on streets that had trees to walking on streets that had no trees at all.')
C('RW-COE-025', A='"I met a traveller from an antique land, / Who said—Two vast and trunkless legs of stone / Stand in the desert"',
  B='"Tell that its sculptor well those passions read / Which yet survive, stamped on these lifeless things"',
  D='"And on the pedestal, these words appear: / My name is Ozymandias, King of Kings"')
C('RW-COE-035', B='Some dogs are trained to find missing people by following the scent of clothing that those people have recently worn.',
  C='Dogs have a much keener sense of smell than humans do, with roughly 300 million scent receptors compared with about 6 million.',
  D='Dogs can be trained to follow dozens of different commands and to respond quickly to hand signals from their handlers.')
C('RW-COE-037', C='Inhabitants of neighboring settlements that had no rock walls along the shore also ate clams regularly throughout the same period.',
  D='Rock walls of similar construction were built at other sites elsewhere in the region, where they served as defenses against raids.')
C('RW-COE-039', B='The ink used throughout the manuscript was a common type that many monasteries in the region used during the period.',
  D='Many other copies of the same sermons, some of them also richly illustrated, were produced in monasteries during the period.')
C('RW-COE-053', A='City foxes ate a wider variety of foods than rural foxes did, including discarded human food found near houses and restaurants.',
  B='Rural foxes were slightly larger on average than city foxes, and they also tended to range over larger territories.',
  D='City foxes were more active at night than during the day, when the streets were crowded with traffic.')
C('RW-COE-056', A='Many of the merchants who lived in the city owned ships that traded goods across the Mediterranean and beyond.',
  B='The city minted its own coins, which were widely used for trade in neighboring regions throughout the period.',
  D='The city’s port handled more ships each year than any other port in the region during the period of its greatest wealth.')
C('RW-COE-058', A='Fish changed their coloring within several days of being moved by researchers to a different type of coral.',
  C='Fish living among red coral were usually reddish in color, while those living among other corals were not.',
  D='The fish’s main predators hunt primarily by sight, locating their prey by its color and shape.')
C('RW-COE-063', B='Students who reread a lesson reported feeling more confident that they understood it than students who explained it did.',
  C='Students who explained a lesson aloud to a partner spent more time studying overall than students who reread it.',
  D='Students said they preferred rereading a lesson on their own to explaining it aloud to a partner.')
C('RW-COE-066', A='The word became much more common in newspapers and magazines after 1950.', B='Several dictionaries published in the 1960s include the word with its modern meaning.')
C('RW-COE-068', A='The beetles’ backs are covered with small bumps that attract water droplets from the air.',
  C='Water droplets were observed forming on the beetles’ backs during foggy mornings in the desert.',
  D='The beetles were most active in the early morning, when fog was usually present in the region.')
C('RW-COE-071', A='Domesticated barley was eventually grown throughout the region, centuries after the site was first occupied.',
  C='The farmers at the site also hunted gazelle and gathered other wild plants for food throughout the year.',
  D='Wild barley still grows near the site today, in the same kinds of soil that the ancient farmers would have used.')
C('RW-COE-073', A='The explorer’s book sold many copies in several countries and was reprinted many times during his lifetime.',
  B='The expedition took place in a region with a harsh climate, where other travelers had also suffered serious hardships.',
  D='Other explorers of the period also wrote travel books about their expeditions, many of which sold well.')
C('RW-COE-077', A='Bilingual children often switched from one language to the other during conversations with the researchers.',
  B='Monolingual children reported enjoying the tests more than bilingual children did, according to the researchers.',
  C='Bilingual children knew more words in total across both of their languages than monolingual children knew in one.')
