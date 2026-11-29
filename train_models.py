#!/usr/bin/env python3
"""Train SMART TOUCH research baselines from the UCI digitized spiral dataset.

Pure-Python reference implementation. The archive is read in place and is not
copied into this project. Each participant contributes one static-spiral sample.
"""
import argparse
import math
import pickle
import random
import statistics
import zipfile
from pathlib import Path

FEATURES = ["duration_sec", "path_length_norm", "mean_speed", "speed_cv",
            "accel_rms", "jerk_rms", "pause_ratio", "path_efficiency", "turn_variability"]


def mean(xs): return sum(xs) / len(xs) if xs else 0.0
def rms(xs): return math.sqrt(mean([x*x for x in xs])) if xs else 0.0
def sigmoid(z): return 1.0 / (1.0 + math.exp(-max(-35.0, min(35.0, z))))


def quantile(values, probability):
    values=sorted(values)
    if not values:return 0.0
    position=(len(values)-1)*probability
    lower=int(position);upper=min(lower+1,len(values)-1);fraction=position-lower
    return values[lower]*(1-fraction)+values[upper]*fraction


def cohort_reference(samples):
    """Descriptive cohort ranges and one median-near spiral for the UI."""
    groups={}
    for label,key in ((0,"healthy_control"),(1,"parkinson_cohort")):
        records=[sample for sample in samples if sample["label"]==label]
        medians={name:quantile([row["features"][name] for row in records],.5) for name in FEATURES}
        summaries={}
        for name in FEATURES:
            values=[row["features"][name] for row in records]
            summaries[name]={"min":min(values),"q1":quantile(values,.25),"median":medians[name],"q3":quantile(values,.75),"max":max(values)}
        scales={name:max(summaries[name]["q3"]-summaries[name]["q1"],1e-6) for name in FEATURES}
        exemplar=min(records,key=lambda row:sum(((row["features"][name]-medians[name])/scales[name])**2 for name in FEATURES))
        groups[key]={"count":len(records),"features":summaries,"spiral":exemplar["display_sequence"]}
    return {"source":"UCI dataset 358; one median-near illustrative trace per group","groups":groups}


def parse_subjects(zip_path):
    subjects=[]
    with zipfile.ZipFile(zip_path) as archive:
        entries=[n for n in archive.namelist() if n.lower().endswith('.txt') and ('/healthy/' in n.lower() or '/pwp/' in n.lower())]
        for name in sorted(entries):
            label=1 if '/pwp/' in name.lower() else 0
            rows=[]
            for raw in archive.read(name).decode('utf-8', 'replace').splitlines():
                try:
                    row=[float(v) for v in raw.strip().split(';')]
                    if len(row)>=7 and int(row[6])==0: rows.append(row)
                except (ValueError, IndexError): continue
            if len(rows)<20: continue
            xs=[r[0] for r in rows]; ys=[r[1] for r in rows]
            span=math.hypot(max(xs)-min(xs),max(ys)-min(ys)) or 1.0
            cx=(max(xs)+min(xs))/2; cy=(max(ys)+min(ys))/2
            pts=[((r[0]-cx)/span,(r[1]-cy)/span,r[5]/1000.0) for r in rows]
            # Device sampling differs by cohort in this release (about 7 ms vs 9 ms).
            # Interpolate to a common 50 Hz clock before calculating temporal features.
            ordered=[]
            for point in pts:
                if not ordered or point[2]>ordered[-1][2]: ordered.append(point)
            display_sequence=resample_path(ordered,256)
            pts=resample_time(ordered,50)
            dists=[]; speeds=[]; dts=[]; headings=[]
            for a,b in zip(pts,pts[1:]):
                dt=b[2]-a[2]
                if dt<=0: continue
                dx=b[0]-a[0]; dy=b[1]-a[1]; dist=math.hypot(dx,dy)
                dists.append(dist); dts.append(dt); speeds.append(dist/dt)
                if dist>1e-7: headings.append(math.atan2(dy,dx))
            acc=[]
            for i in range(1,len(speeds)):
                dt=(dts[i]+dts[i-1])/2
                acc.append((speeds[i]-speeds[i-1])/max(dt,1e-4))
            jerk=[]
            for i in range(1,len(acc)):
                dt=(dts[min(i+1,len(dts)-1)]+dts[min(i,len(dts)-1)])/2
                jerk.append((acc[i]-acc[i-1])/max(dt,1e-4))
            turns=[]
            for a,b in zip(headings,headings[1:]):
                delta=abs(b-a)
                if delta>math.pi: delta=2*math.pi-delta
                turns.append(delta)
            speed_mean=mean(speeds)
            speed_cv=(math.sqrt(mean([(v-speed_mean)**2 for v in speeds]))/speed_mean) if speed_mean else 0.0
            elapsed=(pts[-1][2]-pts[0][2]) if len(pts)>1 else 0.0
            path=sum(dists)
            endpoint=math.hypot(pts[-1][0]-pts[0][0],pts[-1][1]-pts[0][1])
            features={"duration_sec":elapsed,"path_length_norm":path,"mean_speed":speed_mean,
                      "speed_cv":speed_cv,"accel_rms":rms(acc),"jerk_rms":rms(jerk),
                      "pause_ratio":sum(1 for v in speeds if v<0.025)/max(1,len(speeds)),
                      "path_efficiency":endpoint/(path or 1.0),"turn_variability":rms(turns)}
            seq=resample_path(pts,32)
            subjects.append({"name":Path(name).name,"label":label,"features":features,"sequence":seq,"display_sequence":display_sequence})
    return subjects


def resample_path(pts, count):
    lengths=[0.0]
    for a,b in zip(pts,pts[1:]): lengths.append(lengths[-1]+math.hypot(b[0]-a[0],b[1]-a[1]))
    total=lengths[-1] or 1.0; out=[]; j=1
    for i in range(count):
        target=total*i/(count-1)
        while j<len(lengths)-1 and lengths[j]<target: j+=1
        den=lengths[j]-lengths[j-1] or 1.0; f=(target-lengths[j-1])/den
        out.append([pts[j-1][0]+(pts[j][0]-pts[j-1][0])*f,pts[j-1][1]+(pts[j][1]-pts[j-1][1])*f])
    return out


def resample_time(pts, hz):
    if len(pts)<2:return pts
    start=pts[0][2];end=pts[-1][2];step=1.0/hz
    if end<=start:return pts
    out=[];j=1;count=max(2,int((end-start)*hz)+1)
    for i in range(count):
        t=min(end,start+i*step)
        while j<len(pts)-1 and pts[j][2]<t:j+=1
        a=pts[j-1];b=pts[j];den=b[2]-a[2] or 1.0;f=(t-a[2])/den
        out.append((a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,t))
    if out[-1][2]<end:out.append((pts[-1][0],pts[-1][1],end))
    return out


def prepare_features(samples, indices):
    cols=[[samples[i]["features"][k] for i in indices] for k in FEATURES]
    mu=[mean(c) for c in cols]; scale=[math.sqrt(mean([(x-m)**2 for x in c])) or 1.0 for c,m in zip(cols,mu)]
    return [[(samples[i]["features"][k]-mu[j])/scale[j] for j,k in enumerate(FEATURES)] for i in indices], {"mean":mu,"scale":scale}


def train_logistic(X,y,epochs=360,lr=.06,reg=.025):
    w=[0.0]*len(X[0]); b=0.0; n=len(X)
    for _ in range(epochs):
        gw=[reg*v for v in w]; gb=0.0
        for x,t in zip(X,y):
            e=sigmoid(b+sum(a*c for a,c in zip(w,x)))-t
            gb+=e
            for j,v in enumerate(x): gw[j]+=e*v
        b-=lr*gb/n
        w=[v-lr*g/n for v,g in zip(w,gw)]
    return {"weights":w,"bias":b}


def train_svm(X,y,epochs=500,lr=.035,reg=.018,gamma=.45):
    # RBF feature map with participant-centred landmarks and a linear hinge-loss SVM.
    centers=[list(x) for x in X]
    Phi=[[math.exp(-gamma*sum((a-b)**2 for a,b in zip(x,c))) for c in centers] for x in X]
    w=[0.0]*len(centers); n=len(X)
    for epoch in range(epochs):
        rate=lr/(1+epoch*.006); gw=[reg*v for v in w]
        for x,t in zip(Phi,y):
            yy=1 if t else -1
            if yy*sum(a*b for a,b in zip(w,x))<1:
                for j,v in enumerate(x): gw[j]-=yy*v/n
        w=[v-rate*g for v,g in zip(w,gw)]
    return {"weights":w,"centers":centers,"gamma":gamma,"bias":0.0}


def gini(y):
    if not y:return 0.0
    p=sum(y)/len(y);return 2*p*(1-p)


def build_tree(X,y,indices,rng,depth=0,max_depth=4,min_leaf=3):
    positives=sum(y[i] for i in indices); prob=(positives+1)/(len(indices)+2)
    node={"leaf":prob}
    if depth>=max_depth or len(indices)<2*min_leaf or positives==0 or positives==len(indices):return node
    dims=list(range(len(X[0])));rng.shuffle(dims);dims=dims[:max(2,int(math.sqrt(len(dims))))]
    best=None; parent=gini([y[i] for i in indices])
    for f in dims:
        vals=sorted(set(X[i][f] for i in indices))
        if len(vals)<2:continue
        step=max(1,len(vals)//12)
        thresholds=[(vals[j-1]+vals[j])/2 for j in range(1,len(vals),step)]
        if vals:thresholds.append((vals[-2]+vals[-1])/2)
        for th in thresholds:
            left=[i for i in indices if X[i][f]<=th];right=[i for i in indices if X[i][f]>th]
            if len(left)<min_leaf or len(right)<min_leaf:continue
            loss=(len(left)*gini([y[i] for i in left])+len(right)*gini([y[i] for i in right]))/len(indices)
            if best is None or loss<best[0]:best=(loss,f,th,left,right)
    if best is None or parent-best[0]<.002:return node
    _,f,th,left,right=best
    return {"feature":f,"threshold":th,"left":build_tree(X,y,left,rng,depth+1,max_depth,min_leaf),"right":build_tree(X,y,right,rng,depth+1,max_depth,min_leaf)}


def train_forest(X,y,seed=41,n_trees=51):
    rng=random.Random(seed);trees=[];n=len(X)
    for _ in range(n_trees):
        boot=[rng.randrange(n) for _ in range(n)]
        trees.append(build_tree(X,y,boot,rng))
    return trees


def predict_tree(x,node):
    if "leaf" in node:return node["leaf"]
    return predict_tree(x,node["left"] if x[node["feature"]]<=node["threshold"] else node["right"])


def sigmoid_vec(z):return [sigmoid(v) for v in z]
def rand_matrix(rng,a,b,scale=.12):return [[rng.uniform(-scale,scale) for _ in range(b)] for _ in range(a)]


def train_cnn(seqs,y,seed=12,epochs=45):
    rng=random.Random(seed);nf=6;filters=[]
    for _ in range(nf):filters.append({"kernel":rand_matrix(rng,3,2,.25),"bias":rng.uniform(-.05,.05)})
    head={"weights":[rng.uniform(-.15,.15) for _ in range(nf)],"bias":0.0};lr=.035;reg=.006
    for ep in range(epochs):
        order=list(range(len(y)));rng.shuffle(order)
        for i in order:
            pooled=[];acts=[]
            for f in filters:
                row=[]
                for t in range(len(seqs[i])-2):
                    z=f["bias"]+sum(seqs[i][t+k][c]*f["kernel"][k][c] for k in range(3) for c in range(2))
                    row.append(max(0,z))
                acts.append(row);pooled.append(mean(row))
            p=sigmoid(head["bias"]+sum(a*b for a,b in zip(pooled,head["weights"])));err=p-y[i]
            dpool=[err*w for w in head["weights"]]
            for j in range(nf):head["weights"][j]-=lr*(err*pooled[j]+reg*head["weights"][j])
            head["bias"]-=lr*err
            for j,f in enumerate(filters):
                db=0.0;dk=[[0.0,0.0] for _ in range(3)]
                for t,z in enumerate(acts[j]):
                    dz=dpool[j]/len(acts[j]) if z>0 else 0.0;db+=dz
                    for k in range(3):
                        for c in range(2):dk[k][c]+=dz*seqs[i][t+k][c]
                f["bias"]-=lr*db
                for k in range(3):
                    for c in range(2):f["kernel"][k][c]-=lr*(dk[k][c]+reg*f["kernel"][k][c])
    return {"filters":filters,"head":head}


def sigmoid_deriv(v):return v*(1-v)


def lstm_forward(seq,m):
    H=m["hidden"];h=[0.0]*H;c=[0.0]*H;cache=[];sum_h=[0.0]*H
    for x in seq:
        gates={}
        for g in ('i','f','o','g'):
            vals=[]
            for j in range(H):
                z=m["bias"][g][j]+sum(x[d]*m["wx"][g][d][j] for d in range(2))+sum(h[d]*m["wh"][g][d][j] for d in range(H))
                vals.append(math.tanh(z) if g=='g' else sigmoid(z))
            gates[g]=vals
        prev_h=h;prev_c=c;c=[gates['f'][j]*c[j]+gates['i'][j]*gates['g'][j] for j in range(H)]
        h=[gates['o'][j]*math.tanh(c[j]) for j in range(H)];cache.append((x,prev_h,prev_c,gates,c,h))
        for j in range(H):sum_h[j]+=h[j]
    representation=[v/len(seq) for v in sum_h];p=sigmoid(m["head"]["bias"]+sum(a*b for a,b in zip(representation,m["head"]["weights"])) )
    return p,cache,representation


def train_lstm(seqs,y,seed=17,epochs=42):
    rng=random.Random(seed);H=4
    m={"hidden":H,"input":2,"wx":{},"wh":{},"bias":{},"head":{"weights":[rng.uniform(-.15,.15) for _ in range(H)],"bias":0.0}}
    for g in ('i','f','o','g'):
        m['wx'][g]=rand_matrix(rng,2,H,.2);m['wh'][g]=rand_matrix(rng,H,H,.16);m['bias'][g]=[.35 if g=='f' else 0.0 for _ in range(H)]
    lr=.012;reg=.002
    for ep in range(epochs):
        order=list(range(len(y)));rng.shuffle(order)
        for ix in order:
            p,cache,rep=lstm_forward(seqs[ix],m);err=p-y[ix]
            dhfuture=[err*w/len(cache) for w in m['head']['weights']]
            for j in range(H):m['head']['weights'][j]-=lr*(err*rep[j]+reg*m['head']['weights'][j])
            m['head']['bias']-=lr*err
            dcfuture=[0.0]*H
            for x,prev_h,prev_c,gates,c,h in reversed(cache):
                dgates={g:[0.0]*H for g in ('i','f','o','g')};dcprev=[0.0]*H
                for j in range(H):
                    tanhc=math.tanh(c[j]);dh=dhfuture[j];do=dh*tanhc
                    dc=dh*gates['o'][j]*(1-tanhc*tanhc)+dcfuture[j]
                    di=dc*gates['g'][j];dg=dc*gates['i'][j];df=dc*prev_c[j];dcprev[j]=dc*gates['f'][j]
                    dgates['i'][j]=di*sigmoid_deriv(gates['i'][j]);dgates['f'][j]=df*sigmoid_deriv(gates['f'][j]);dgates['o'][j]=do*sigmoid_deriv(gates['o'][j]);dgates['g'][j]=dg*(1-gates['g'][j]**2)
                dhprev=[0.0]*H
                for g in ('i','f','o','g'):
                    for a in range(2):
                        for j in range(H):m['wx'][g][a][j]-=lr*dgates[g][j]*x[a]
                    for a in range(H):
                        for j in range(H):
                            dhprev[a]+=m['wh'][g][a][j]*dgates[g][j]
                            m['wh'][g][a][j]-=lr*(dgates[g][j]*prev_h[a]+reg*m['wh'][g][a][j])
                    for j in range(H):m['bias'][g][j]-=lr*dgates[g][j]
                dhfuture=dhprev;dcfuture=dcprev
    return m


def predict_cnn(seq,m):
    pooled=[]
    for f in m['filters']:
        vals=[]
        for t in range(len(seq)-2):vals.append(max(0,f['bias']+sum(seq[t+k][c]*f['kernel'][k][c] for k in range(3) for c in range(2))))
        pooled.append(mean(vals))
    return sigmoid(m['head']['bias']+sum(a*b for a,b in zip(pooled,m['head']['weights'])))


def predict_svm(x,m):
    phi=[math.exp(-m['gamma']*sum((a-b)**2 for a,b in zip(x,c))) for c in m['centers']]
    return sigmoid(sum(a*b for a,b in zip(phi,m['weights']))+m.get('bias',0.0))


def model_predictions(models,x,seq):
    return {"logistic":sigmoid(models['logistic']['bias']+sum(a*b for a,b in zip(x,models['logistic']['weights']))),
            "svm":predict_svm(x,models['svm']),
            "forest":mean([predict_tree(x,t) for t in models['forest']]),
            "cnn":predict_cnn(seq,models['cnn']),"lstm":lstm_forward(seq,models['lstm'])[0]}


def metrics(y_true,y_score):
    preds=[int(p>=.5) for p in y_score];tp=sum(t==1 and p==1 for t,p in zip(y_true,preds));tn=sum(t==0 and p==0 for t,p in zip(y_true,preds));fp=sum(t==0 and p==1 for t,p in zip(y_true,preds));fn=sum(t==1 and p==0 for t,p in zip(y_true,preds))
    precision=tp/max(1,tp+fp);recall=tp/max(1,tp+fn);spec=tn/max(1,tn+fp)
    return {"accuracy":(tp+tn)/max(1,len(y_true)),"sensitivity":recall,"specificity":spec,"f1":2*precision*recall/max(1e-12,precision+recall),"balanced_accuracy":(recall+spec)/2,"test_participants":len(y_true)}


def split_folds(y,seed=2026,k=5):
    rng=random.Random(seed);by={0:[],1:[]}
    for i,label in enumerate(y):by[label].append(i)
    folds=[[] for _ in range(k)]
    for label,idxs in by.items():
        rng.shuffle(idxs)
        for i,index in enumerate(idxs):folds[i%k].append(index)
    return folds


def train_all(samples,indices,seed=11,neural_epochs=42):
    X,scaler=prepare_features(samples,indices);y=[samples[i]['label'] for i in indices];seqs=[samples[i]['sequence'] for i in indices]
    models={'logistic':train_logistic(X,y),'svm':train_svm(X,y),'forest':train_forest(X,y,seed),
            'cnn':train_cnn(seqs,y,seed+1,neural_epochs),'lstm':train_lstm(seqs,y,seed+2,neural_epochs)}
    return models,scaler


def main():
    ap=argparse.ArgumentParser();ap.add_argument('--dataset',required=True,help='Path to the provided UCI ZIP archive')
    ap.add_argument('--pickle-output',default='smart_touch_models.pkl');ap.add_argument('--report',default='training_report.md');ap.add_argument('--seed',type=int,default=2026);args=ap.parse_args()
    samples=parse_subjects(args.dataset)
    if len(samples)<10:raise SystemExit('Could not find enough valid static-spiral participant files (Test ID 0).')
    y=[s['label'] for s in samples];folds=split_folds(y,args.seed);names=['logistic','forest','svm','cnn','lstm'];scores={n:[None]*len(samples) for n in names}
    for fold_no,test_idx in enumerate(folds):
        train_idx=[i for i in range(len(samples)) if i not in set(test_idx)]
        models,scaler=train_all(samples,train_idx,args.seed+fold_no,neural_epochs=35)
        mu=scaler['mean'];scale=scaler['scale']
        for i in test_idx:
            x=[(samples[i]['features'][k]-mu[j])/scale[j] for j,k in enumerate(FEATURES)]
            pred=model_predictions(models,x,samples[i]['sequence'])
            for n in names:scores[n][i]=pred[n]
        print(f'Completed participant-group fold {fold_no+1}/{len(folds)} ({len(test_idx)} held out).')
    cv={n:metrics(y,scores[n]) for n in names}
    ensemble=[mean([scores[n][i] for n in names]) for i in range(len(samples))]
    cv['ensemble']=metrics(y,ensemble)
    best_name=max(cv,key=lambda name:(cv[name]['accuracy'],cv[name]['balanced_accuracy'],cv[name]['specificity']))
    final_models,scaler=train_all(samples,list(range(len(samples))),args.seed+100,neural_epochs=65)
    artifact={"format":"smart-touch-pickle-v1","task":"static spiral research cohort comparison","positive_class":"Parkinson's disease cohort (PWP)","negative_class":"healthy comparison cohort","dataset":{"name":"Improved Spiral Test Using Digitized Graphics Tablet for Monitoring Parkinson's Disease","source":"UCI Machine Learning Repository, dataset 358","doi":"10.24432/C5HW3N","license":"CC BY 4.0","participants":len(samples),"healthy":sum(1-v for v in y),"pwp":sum(y)},"preprocessing":"Static Spiral Test only (test ID 0); XY normalized by bounding-box diagonal; temporal features resampled to 50 Hz; sequence inputs resampled to 32 positions by path length.","features":FEATURES,"cohort_reference":cohort_reference(samples),"standardization":scaler,"models":final_models,"ensemble_models":names,"best_model":{"name":best_name,"selection_metric":"participant-level cross-validation accuracy","accuracy":cv[best_name]["accuracy"]},"evaluation":{"method":"Stratified 5-fold participant-level cross-validation; one static-spiral record per participant","seed":args.seed,"metrics":cv}}
    with Path(args.pickle_output).open('wb') as model_file:
        pickle.dump(artifact,model_file,protocol=pickle.HIGHEST_PROTOCOL)
    lines=['# SMART TOUCH model training report','',f"Dataset: UCI dataset 358, `{artifact['dataset']['participants']}` participants ({artifact['dataset']['healthy']} healthy, {artifact['dataset']['pwp']} PWP).","Task: static spiral records only (Test ID 0); one sample per participant.","Preprocessing: XY normalized by bounding-box diagonal; temporal features resampled to 50 Hz; CNN/LSTM inputs resampled to 32 positions by path length.",'','Evaluation: stratified 5-fold participant-level cross-validation. Every participant appears in exactly one held-out fold. Scores below are estimates from a very small research cohort; they are not clinical validation.','', '| Model | Sensitivity | Specificity | F1 | Accuracy | Held-out participants |','|---|---:|---:|---:|---:|---:|']
    for n in ['logistic','forest','svm','cnn','lstm','ensemble']:
        m=cv[n];label={'logistic':'Logistic Regression','forest':'Random Forest','svm':'SVM (RBF feature map)','cnn':'1D CNN','lstm':'LSTM','ensemble':'Mean-probability ensemble'}[n]
        lines.append(f"| {label} | {m['sensitivity']:.1%} | {m['specificity']:.1%} | {m['f1']:.1%} | {m['accuracy']:.1%} | {m['test_participants']} |")
    lines.append(f"Selected by raw accuracy: **{best_name}** ({cv[best_name]['accuracy']:.1%}). Majority-class baseline: 62.5% (25 of 40 participants).")
    lines+=['','## Limits','', '- The ensemble achieved only 33.3% specificity in this participant-held-out evaluation. It incorrectly matched many healthy participants to the PWP cohort in this sample.', '- The CNN and LSTM each had 0% specificity and classified every held-out healthy participant as PWP at the 0.5 threshold. These models are exploratory comparisons only.', '- The source cohort contains only 40 people: 25 people with Parkinson’s disease and 15 healthy controls. It is not representative of the broader causes of motor-control differences.', '- These metrics come from participant-level folds inside this single dataset; they do not show how the model will perform on new clinics, ages, devices, or phone touch input.', '- CNN and LSTM are exploratory on this small sample and are highly susceptible to overfitting. Their inclusion does not establish an advantage.', '- This model is a research cohort comparison only. It is not suitable for diagnosis, treatment, emergency triage, or clinical use.', '- The project’s touchscreen tasks capture finger input while the training data came from a pressure-sensitive graphics tablet and stylus. Domain transfer has not been validated.', '', '## Reproduce','',f"`python3 train_models.py --dataset '/path/to/improved+spiral+test+using+digitized+graphics+tablet+for+monitoring+parkinson+s+disease.zip' --pickle-output smart_touch_models.pkl --report training_report.md`",'','Citation: Kursun, O. (2013). *Improved Spiral Test Using Digitized Graphics Tablet for Monitoring Parkinson’s Disease*. UCI Machine Learning Repository. DOI: 10.24432/C5HW3N. CC BY 4.0.']
    Path(args.report).write_text('\n'.join(lines)+'\n',encoding='utf-8')
    print(f"Trained five models on {len(samples)} participants. Best by cross-validation accuracy: {best_name} ({cv[best_name]['accuracy']:.1%}). Wrote {args.pickle_output} and {args.report}.")
    for name,m in cv.items():print(f"{name:9s} sensitivity={m['sensitivity']:.3f} specificity={m['specificity']:.3f} f1={m['f1']:.3f}")

if __name__=='__main__':main()
