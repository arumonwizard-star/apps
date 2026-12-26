import csv,json,re,os,jaconv,math
import japanese_personal_name_dataset as J, wordfreq, fugashi
from lists import *
D=os.path.join(J.__path__[0],'dataset')+'/'
H=re.compile(r'^[ぁ-ゖー]+$')
hira=lambda s:jaconv.kata2hira(s)
out={}
# 名字：同じ読みはまとめる
m={}
for k,n,y,_ in csv.reader(open(D+'last_name_org.csv')):
    n=int(n)
    if not H.match(y):continue
    e=m.setdefault(y,[0,[]]);e[0]+=n;e[1].append((n,k))
out['sei']=[['・'.join(k for _,k in sorted(e[1],reverse=True)[:2]),y,round(e[0]/1000,1)] for y,e in m.items()]
# 名前：実際の文章での頻度＋表記の多さ＋代表的な名前を重く
TOP={'m':"たろう いちろう じろう けんた しょうた だいすけ たくや けんじ ひろし たかし つよし ゆうき ゆうと はると そうた りく れん かいと だいき なおき ともや しょう しゅん りょう りょうた たつや かずや けいすけ こうじ しんじ まさと まこと さとし あきら ゆうすけ ゆうた しゅんすけ こうへい こうき ひろき ひでき としお まさお かずお よしお けん じゅん てつや とおる おさむ みのる しげる まなぶ あつし きよし すすむ ゆうや ひろゆき としゆき たかゆき よしひろ まさひろ やすひろ たけし しんや そら ゆうま みなと あおい いつき はやと りゅうせい ゆいと こうた ゆうだい たいが そうすけ りゅうのすけ しんのすけ けいた あきひろ かずき まさき ともき たくみ わたる".split(),
'f':"はなこ ようこ けいこ ひろこ ゆうこ ゆみこ くみこ あきこ よしこ かずこ さちこ のりこ みちこ じゅんこ なおこ ともこ きょうこ れいこ まゆみ あゆみ ゆみ めぐみ なおみ ひとみ かおり さおり しおり みほ まい あい みか ゆか りか えり まり まみ えみ くみ あやか さやか はるか ももか あや みき さき ゆき みゆき ちえ ともみ なつみ なな ななみ みさき まお りな れな ひな ひなた さくら あかり ひまり ゆい ゆいな めい りん りお みお みゆ みう あおい つむぎ ほのか まどか すみれ かえで かな かなこ まな まなみ みなみ ちひろ ちはる ことね こころ いちか えま さら しほ すず のぞみ かすみ りさ りえ りこ ゆうか ゆな わかな".split()}
g={}
FD=wordfreq.get_frequency_dict('ja')
for s,f in(('m','man'),('f','woman')):
    for t in('opti','org'):
        for r in csv.reader(open(D+f'first_name_{f}_{t}.csv')):
            y=r[0]
            if not H.match(y) or len(y)<2:continue
            fr=sum(sorted((FD.get(k,0) for k in set(r[2:]) if len(k)>1),reverse=True)[:6])
            w=min(6,fr*1.5e5)+len(r)*(.02 if t=='opti' else .01)
            e=g.setdefault(y,{'m':0,'f':0});e[s]=max(e[s],w)
for s in TOP:
    for y in TOP[s]:g.setdefault(y,{'m':0,'f':0})[s]+=14
l=[[y,y,round(e['m']+e['f'],2),'m' if e['m']>5*e['f'] else 'f' if e['f']>5*e['m'] else 'mf'] for y,e in g.items()]
l.sort(key=lambda x:-x[2]);out['mei']=[x for x in l if x[2]>=.09][:2600]
fam=[]
for x in FAMOUS.replace('\n','').split('|'):
    a,b,c=x.split(' ');assert H.match(b),x
    fam.append([a,b,int(c[-1]),c[:-1]])
out['yumei']=fam
def p(s,pop,w=4):
    r=[]
    for x in s.split('|'):
        a=x.split(' ');k=a[0];y=hira(a[-1]);assert H.match(y),x
        r.append([k,y,w if k in pop else 1])
    return r
out['animal']=p(ANIMAL,POPA);out['food']=p(FOOD,POPF)
out['pref']=[[k,y,1] for k,y in zip(PREFK,PREF)];assert len(PREF)==47==len(PREFK)
out['country']=p(COUNTRY,POPC)
# 自由な単語
w={}
def add(k,y,v):
    e=w.setdefault(y,[0,[]]);e[0]+=v
    if k not in e[1]:e[1].append(k)
for s,v in((THING,6),(ANIMAL,4),(FOOD,4),(COUNTRY,1.2)):
    for k,y,_ in p(s,[]):add(k,y,v)
for k,y,_ in out['pref']:add(k,y,1.2)
T=fugashi.Tagger();n=0
for x in wordfreq.top_n_list('ja',45000):
    if not re.match(r'^[ぁ-ゖァ-ヺー一-龥々]+$',x):continue
    t=T(x)
    if len(t)!=1:continue
    f=t[0].feature
    if f.pos1!='名詞' or f.pos2!='普通名詞' or not f.kana:continue
    y=hira(f.kana)
    if not H.match(y) or len(y)<2 or(len(x)==1 and re.match('[ぁ-ヺ]',x)) :continue
    v=min(1,wordfreq.word_frequency(x,'ja')**.5*110)*(1 if f.pos3=='一般' else .35)
    if y in w and x in w[y][1]:continue
    add(x,y,v);n+=1
out['word']=sorted(([('・'.join(e[1][:2])),y,round(e[0],2)] for y,e in w.items()),key=lambda x:-x[2])[:9000]
s={k:';'.join(','.join(map(str,r)) for r in v) for k,v in out.items()}
os.makedirs('../src',exist_ok=True)
open('../src/data.js','w').write('window.DATA='+json.dumps(s,ensure_ascii=False)+';')
for k,v in out.items():print(k,len(v),v[:4],v[-3:])
