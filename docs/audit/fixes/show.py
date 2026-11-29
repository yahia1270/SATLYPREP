import csv,sys,json
import os
B={r['code']:r for r in csv.DictReader(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../data/satlyprep_all_questions_with_gridins.csv')))}
I=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'issues.json')))
F=['difficulty','passageText','promptText','choiceA','choiceB','choiceC','choiceD','correctChoice','acceptedAnswers','explanation','hintA','hintB','hintC','hintD']
for c in sys.argv[1:]:
    r=B[c]; print('=====',c,r['topicSlug'],r['questionType'])
    for f in F:
        if r[f]: print(f'[{f}]',r[f])
    for i in I.get(c,[]): print('  !',i['sev'],i['cat'],':',i['problem'][:200])
