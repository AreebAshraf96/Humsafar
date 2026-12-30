"""Private document reading. Raw OCR text and identity numbers are not returned."""
from datetime import datetime
import re
import unicodedata
from zoneinfo import ZoneInfo
import cv2
import numpy as np

ocr_engine = None
EXPIRY = r"^(?:(?:date\s*(?:of\s*)?)?(?:expiry|expiration)(?:\s*date)?|exp\.?(?:\s*date)?|valid(?:ity)?\s*(?:up\s*to|upto|until|till|through|to)?|d\.?\s*o\.?\s*e\.?)\b"
NAME = r"^(?:full\s*name|name(?:\s*of\s*(?:holder|driver))?)\b"
NUMBER = r"^(?:(?:driving\s+)?licen[cs]e|lic\.?|d\.?\s*l\.?)\s*(?:number|no\.?|#)\s*[:\-]?"

def load_ocr():
    global ocr_engine
    try:
        from rapidocr import RapidOCR
        ocr_engine = RapidOCR(params={"Global.log_level":"error","EngineConfig.onnxruntime.intra_op_num_threads":2,"EngineConfig.onnxruntime.inter_op_num_threads":2})
    except Exception:
        ocr_engine = None

def ocr_available():
    return ocr_engine is not None

def normalized_name(value):
    value=unicodedata.normalize("NFKD", value)
    return " ".join("".join(c.casefold() if c.isalpha() else " " for c in value).split())

def parse_date(value, date_order=None):
    value = re.sub(r"(?<=\d)\.(?=\d)", "/", value.strip()).replace(".", "").replace(",", " ")
    value = re.sub(r"\s+", " ", value)
    match = re.search(r"\b(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/ ](?:[A-Za-z]{3,9}|\d{1,2})[-/ ]\d{4})\b", value)
    if not match:
        return None, False
    token=match.group(1)
    parts=re.split(r"[-/ ]", token)
    if len(parts[0]) != 4 and parts[1].isdigit() and int(parts[0])<=12 and int(parts[1])<=12 and parts[0]!=parts[1] and date_order!="DMY":
        return None, True
    for fmt in ("%Y-%m-%d","%Y/%m/%d","%d-%m-%Y","%d/%m/%Y","%d %m %Y","%d-%b-%Y","%d %b %Y","%d/%b/%Y","%d-%B-%Y","%d %B %Y","%d/%B/%Y"):
        try:
            return datetime.strptime(token, fmt).date(), False
        except ValueError:
            pass
    return None, False

def labelled_value(lines, pattern):
    values=[]
    for index,line in enumerate(lines):
        match=re.match(pattern,line,re.I)
        if not match:
            continue
        value=line[match.end():].strip(" :.-")
        if not value and index+1<len(lines):
            candidate=lines[index+1]
            if not any(re.match(p,candidate,re.I) for p in (EXPIRY,NAME,NUMBER,r"^(?:father|birth|issue|address|cnic|blood)\b")):
                value=candidate
        value=re.split(r"\s+(?=(?:expiry|date of|licence no|license no|father.?s? name|cnic|address)\s*[:.-])",value,flags=re.I)[0]
        if value:
            values.append(value)
    return list(dict.fromkeys(values))

def check_text(lines, declared_name="", today=None, date_order=None):
    today=today or datetime.now(ZoneInfo("Asia/Karachi")).date()
    lines=[re.sub(r"\s+"," ",line.replace("：",":")).strip() for line in lines]
    dates=[]
    ambiguous=False
    for value in labelled_value(lines,EXPIRY):
        parsed,uncertain=parse_date(value,date_order)
        ambiguous=ambiguous or uncertain
        if parsed:
            dates.append(parsed)
    unique=set(dates)
    expiry=next(iter(unique)) if len(unique)==1 and not ambiguous else None
    expiry_status="ambiguous" if ambiguous or len(unique)>1 else "unreadable" if expiry is None else "expired" if expiry<today else "valid"
    names=labelled_value(lines,NAME)
    expected=normalized_name(declared_name)
    normalized=list(dict.fromkeys(normalized_name(n) for n in names))
    name_status="not_provided" if not expected else "unreadable" if len(normalized)!=1 else "consistent" if normalized[0]==expected else "different"
    number_present=any(5<=len(re.sub(r"[^A-Za-z0-9]","",value))<=30 for value in labelled_value(lines,NUMBER))
    joined=" ".join(lines)
    sample=bool(re.search(r"\b(?:SYNTHETIC|SPECIMEN|NOT A REAL|SAMPLE DOCUMENT)\b",joined,re.I))
    recognized=bool(re.search(r"DRIVING\s+LICEN[CS]E",joined,re.I) and re.search(r"SINDH|PAKISTAN",joined,re.I))
    kind="sample" if sample else "recognized" if recognized else "unrecognized"
    reasons=[{"valid":"Expiry date read successfully.","expired":"This licence has expired. Upload a current licence.","ambiguous":"We found more than one possible expiry date. Take a straight, glare-free photo.","unreadable":"We could not read the expiry date. Include the whole licence, including its expiry label."}[expiry_status],{"consistent":"The printed name matches the name you entered.","different":"The printed name does not match. Check your spelling or upload your own licence.","unreadable":"We could not read the printed name. Make sure the name is sharp and uncovered.","not_provided":"Enter your full name exactly as printed on the licence."}[name_status]]
    if not number_present:
        reasons.append("We could not read the licence number. Keep that part of the card visible.")
    if kind=="sample":
        reasons.append("A sample or test document cannot be accepted.")
    elif kind=="unrecognized":
        reasons.append("Show the complete driving licence, including its heading and issuing region.")
    return {"state":"review_required","expiryDate":expiry.isoformat() if expiry else None,"expiryStatus":expiry_status,"nameStatus":name_status,"licenceNumberPresent":number_present,"documentTypeStatus":kind,"reasons":reasons}

def image_quality(image):
    gray=cv2.cvtColor(image,cv2.COLOR_BGR2GRAY)
    return {"resolutionOk":min(gray.shape)>=320,"sharpnessOk":float(cv2.Laplacian(gray,cv2.CV_64F).var())>=35,"lightingOk":float(np.mean(gray))>=25 and float(np.std(gray))>=8}

def _prepared(image):
    # A second contrast-normalized pass helps glare/uneven lighting without
    # changing characters or inventing a missing document field.
    ratio=min(1.5,2200/max(image.shape[:2]))
    resized=cv2.resize(image,None,fx=ratio,fy=ratio,interpolation=cv2.INTER_CUBIC if ratio>1 else cv2.INTER_AREA)
    gray=cv2.cvtColor(resized,cv2.COLOR_BGR2GRAY)
    gray=cv2.createCLAHE(clipLimit=2.0,tileGridSize=(8,8)).apply(gray)
    return cv2.cvtColor(gray,cv2.COLOR_GRAY2BGR)

def _read(image):
    output=ocr_engine(image)
    texts=list(output.txts) if output.txts is not None else []
    scores=list(output.scores) if output.scores is not None else []
    boxes=list(output.boxes) if getattr(output,"boxes",None) is not None else []
    rows=[]
    for index,(text,score) in enumerate(zip(texts,scores)):
        if float(score)<0.85:
            continue
        text=str(text).strip()
        rows.append((text,float(score)))
        # Labels and values often occupy separate OCR boxes on a two-column card.
        label_match=next((re.match(p,text,re.I) for p in (EXPIRY,NAME,NUMBER) if re.match(p,text,re.I)),None)
        if boxes and index<len(boxes) and label_match and not text[label_match.end():].strip(" :.-"):
            box=np.asarray(boxes[index])
            x=float(box[:,0].max()); y=float(box[:,1].mean()); h=max(10.,float(np.ptp(box[:,1])))
            right=[]
            for j,(other,confidence) in enumerate(zip(texts,scores)):
                if j==index or j>=len(boxes) or float(confidence)<0.85:
                    continue
                candidate=np.asarray(boxes[j])
                if float(candidate[:,0].min())>=x-5 and abs(float(candidate[:,1].mean())-y)<=h*0.7:
                    right.append((float(candidate[:,0].min()),str(other),float(confidence)))
            if right:
                right.sort()
                rows.append((text+" "+right[0][1],min(float(score),right[0][2])))
    return rows

def document_checks(licence,selfie,declared_name=""):
    quality={"licence":image_quality(licence),"selfie":image_quality(selfie)}
    if ocr_engine is None:
        return {"state":"unavailable","expiryDate":None,"expiryStatus":"unreadable","nameStatus":"unreadable","licenceNumberPresent":False,"reasons":["The document reader is offline. Please try again shortly."],"quality":quality}
    try:
        candidates=[]
        variants=[licence,_prepared(licence),cv2.rotate(licence,cv2.ROTATE_180),cv2.rotate(licence,cv2.ROTATE_90_CLOCKWISE)]
        for image in variants:
            entries=_read(image)
            lines=[text for text,_ in entries]
            # Only the explicitly configured Pakistan/Sindh service interprets
            # numeric regional dates as day/month/year. Unknown layouts stay ambiguous.
            layout=any(re.search(r"SINDH|PAKISTAN",line,re.I) for line in lines)
            result=check_text(lines,declared_name,date_order="DMY" if layout else None)
            relevant=[score for text,score in entries if any(re.match(p,text,re.I) for p in (EXPIRY,NAME,NUMBER))]
            result["ocrConfidence"]=min(relevant) if len(relevant)>=3 else 0
            candidates.append(result)
            if result["expiryStatus"]=="valid" and result["nameStatus"]=="consistent" and result["licenceNumberPresent"] and result["documentTypeStatus"]=="recognized" and result["ocrConfidence"]>=0.90:
                break
        def rank(r):
            return (r["expiryStatus"] in ("valid","expired"))*4+(r["nameStatus"]=="consistent")*3+r["licenceNumberPresent"]*2+(r["documentTypeStatus"]=="recognized")
        result=max(candidates,key=rank)
        readable_dates={r["expiryDate"] for r in candidates if r["expiryDate"]}
        if len(readable_dates)>1:
            result.update(expiryDate=None,expiryStatus="ambiguous")
            result["reasons"]= ["The expiry date could not be read consistently. Take another straight photo."]
    except Exception:
        result={"state":"unavailable","expiryDate":None,"expiryStatus":"unreadable","nameStatus":"unreadable","licenceNumberPresent":False,"reasons":["The document reader could not finish. Please try again."]}
    for label,checks in quality.items():
        for key,message in [("resolutionOk","is too small"),("sharpnessOk","looks blurry"),("lightingOk","needs better lighting")]:
            if not checks[key]:
                result["reasons"].append(label.capitalize()+" photo "+message+". Please take another photo.")
    result["quality"]=quality
    if result["state"]!="unavailable" and result["expiryStatus"]=="valid" and result["nameStatus"]=="consistent" and result["licenceNumberPresent"] and result.get("documentTypeStatus")=="recognized" and result.get("ocrConfidence",0)>=0.90 and all(all(q.values()) for q in quality.values()):
        result["state"]="passed"
    return result
