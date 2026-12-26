# 誘導の読み上げ音声を作る。要 pip install pyopenjtalk-plus numpy、ffmpeg、node
# 声：HTS Voice "Mei"（MMDAgent Project Team, Nagoya Institute of Technology, CC BY 3.0）
import subprocess,json,os,base64,numpy as np,pyopenjtalk as P
R=os.path.dirname(os.path.abspath(__file__))+'/../src/'
L=json.loads(subprocess.check_output(['node','-e',f"require('{R}routines.js');console.log(JSON.stringify(Lead.all()))"]))
keep={};
for s in L:
    say=s.replace('「','').replace('」','').replace('十の位','じゅうのくらい').replace('一の位','いちのくらい').replace('虎','とら').replace('3足す4','さん、たす、よん')
    x,sr=P.tts(say,speed=.95);x=(x/abs(x).max()*26000).astype('<i2')
    keep[s]=base64.b64encode(subprocess.run(['ffmpeg','-y','-loglevel','error','-f','s16le','-ar',str(sr),'-ac','1','-i','-','-ar','24000','-b:a','40k','-f','mp3','-'],input=x.tobytes(),check=True,stdout=subprocess.PIPE).stdout).decode()
    print(P.g2p(say,kana=True))
json.dump(keep,open(R+'voice.json','w'),ensure_ascii=False,indent=0)
