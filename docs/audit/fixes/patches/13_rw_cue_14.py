# Batch 13-14: final answer-length cue items. RW-COE-060 is left as is: its choices are short quotations from a
# copyrighted novel, and lengthening them would mean reproducing more of that text.
P = {}
W = 'Answer-length cue: the key was much longer than every other choice. Distractors lengthened to match, each still embodying the same misreading.'
def C(code, **ch):
    assert CUR[code]['correctChoice'] not in ch, code
    P[code] = {**{'choice' + L: v for L, v in ch.items()}, '_why': W}

C('RW-INF-073', D='the dwelling was built during a severe drought, when the trees used for its beams grew very little.')
C('RW-INF-083', D='proved that the app’s brain-training games improve users’ general intelligence over time.')
C('RW-INF-100', A='need to be completely rebuilt after every winter.')
C('RW-INF-102', B='unaware of the higher wages that nearby farms paid their workers.')
C('RW-INF-103', B='children who wait in plain waiting rooms have more serious illnesses.')
C('RW-INF-104', D='the method of counting sediment layers cannot be used to measure time at all.')
C('RW-INF-105', C='fly faster and farther than most other kinds of birds.')
C('RW-INF-108', A='they no longer needed any information about prices in distant markets.')
