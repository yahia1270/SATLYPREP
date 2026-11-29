# Batch 13-11: answer-length cue (Command of Evidence). Data distractors restate only values in each item's table.
P = {}
W = 'Answer-length cue: the key was much longer than every other choice. Distractors lengthened to match, each still embodying the same misreading.'
def C(code, **ch):
    assert CUR[code]['correctChoice'] not in ch, code
    P[code] = {**{'choice' + L: v for L, v in ch.items()}, '_why': W}

C('RW-COE-083', A='At its peak, the city’s population was larger than that of any of the rival port cities along the same stretch of coast, and its merchants were famous.',
  D='A rival city built a larger and deeper harbor during the same period, attracting some merchants and ship owners away from the declining port.')
C('RW-COE-090', C='The newspaper that published the speech had a large readership, and the speech was later reprinted in several other newspapers across the country.')
C('RW-COE-099', D='At both Site A and Site B, the estimated population of the wading bird was lower in 2016 than it had been in 2014, falling to 205 and 230.')
C('RW-COE-100', D='Spinach had the highest organic share of the four products in both 2019 and 2023, rising from 21% in 2019 to 30% in 2023.')
C('RW-COE-104', B='Total attendance rose from 6,000 in 2019–2020, when there were five productions, to 6,400 in 2021–2022 and then to 7,600 in 2022–2023.')
C('RW-COE-105', D='More butterflies were recovered in Mexico from the Texas release, 90, than from either of the other release locations, with 75 from Kansas and 60 from Minnesota.')
C('RW-COE-107', D='The irrigated field reached its highest yield in the table, 5.3 tons per hectare, when 150 kg of fertilizer was applied, up from 3.1 tons with no fertilizer.')
C('RW-COE-108', B='Retirees volunteered more hours than any other group in every month shown, with 340 hours in January, 330 in April, and 360 in July.')
C('RW-COE-109', A='Respondents aged 18–29 had the highest rate of correct identification of any age group, both with a source label (71%) and without one (63%).')
C('RW-COE-114', A='Temperatures in both neighborhoods were lower on Thursday than on Wednesday, the hottest day of the heat wave shown.',
  B='The highest temperature in the table, 39°C, was recorded on Wednesday in the neighborhood with few street trees.')
C('RW-COE-115', B='At the deep site, survival rates ranged only from 63% to 70%, regardless of coral source, while at the shallow site they ranged from 38% to 74%.')
C('RW-COE-116', A='Fall visitation rose by 65,000 between 2010 and 2020, from 95,000 to 160,000, the largest increase of any season.')
C('RW-COE-117', B='Students who took laptop notes scored highest of all groups on factual questions, with an average of 82, compared with 81 for handwritten notes.')
C('RW-COE-118', D='By 2025, at least 88% of households in every region had internet access, compared with as few as 21% in 2005.')
C('RW-COE-119', D='Workers who received step goals and weekly feedback averaged 1,700 more steps during the program than workers who received step goals only, 8,900 compared with 7,200.')
C('RW-COE-120', D='Total funding rose from $23.5 million in 2014 to $26.0 million in 2024, an increase of $2.5 million.')
C('RW-COE-125', A='Lacrosse membership in 2023 was 390, compared with 640 for baseball, the sport with the next-lowest membership in 2023, and 1,180 for soccer.')
C('RW-COE-131', B='Interactive displays were the most preferred format among visitors under 30, chosen by 48% of respondents in that group, compared with 22% of older visitors.')
C('RW-COE-135', B='Northgate’s average stay fell by 1.7 days between 2015 and 2025, from 4.1 to 2.4 days, more than the decline at St. Clair.')
C('RW-COE-136', B='Neither bees nor moths visited the flowers frequently between 6:00 and 8:00 p.m., when the flowers had already wilted, with only 1 bee visit per hour.')
C('RW-COE-139', D='In 2022, the program received more engineering applications, 320, than biology and economics applications combined, though that was no longer true by 2024.')
C('RW-COE-141', B='In July, Site Q had the most visits of the three websites, with 5.0 million.')
C('RW-COE-142', C='Children who had not eaten lunch ate nearly the same percentage of cookies after either commercial, at 71% after the food commercial and 68% after the toy commercial, respectively.')
C('RW-COE-143', C='In-person orders made up 62% of all orders in 2019, the largest share of any ordering method in any of the three years shown.')
C('RW-COE-147', A='Satisfaction for on-time deliveries ranged only from 8.4 to 8.9, regardless of the delivery window that was promised to customers.')
C('RW-COE-148', D='Seed feeders attracted 3 fewer bird species in spring than in winter, dropping from 14 species to 11.')
C('RW-COE-150', D='City residents who moved to small towns began saving a larger share of their income within a year of moving, according to surveys.')
C('RW-COE-154', C='Colonies made up entirely of bold spiders captured more prey than colonies made up entirely of shy spiders did over the study period.')
C('RW-COE-156', C='Religious paintings continued to be produced in some parts of Europe throughout the 1600s, though less often in the Dutch Republic.')
C('RW-COE-157', C='Pollinators such as bees and butterflies visit the wildflower most often in the middle of its blooming period.')
C('RW-COE-158', C='The price of books fell sharply in the decades after printing presses were introduced in each region.')
C('RW-COE-159', C='Octopuses of this species hid in rock crevices on the seafloor when no coconut shells were available nearby.')
C('RW-COE-160', D='People who reported high life satisfaction were more likely than others to say they would be willing to keep a gratitude journal every day.')
C('RW-COE-162', B='Members of the species catch insects more successfully on moonlit nights than on very dark nights.')
C('RW-COE-163', D='Steel samples with the coating weighed slightly more than uncoated samples did after the coating had dried.')
C('RW-COE-166', B='Newcomers who wrote longer and more detailed first posts received more replies and also posted more often over the following year than newcomers who wrote short first posts.')
C('RW-COE-167', D='The band of rock is darker in color than the layers of rock above and below it in the cliffs.')
C('RW-COE-168', A='Children in cities with more libraries per resident also reported reading more books for pleasure outside of school.')
C('RW-COE-169', B='Elephants responded to recordings of lion roars by moving toward the sound together, with adults surrounding the young in the group.')
