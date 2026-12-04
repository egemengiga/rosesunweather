#!/usr/bin/env python3
"""
EUMETSAT WMS msg_fes:clm Cadence & Lag Telemetry Logger
Süreç: 60 saniyede bir GetCapabilities sorgular, default time değiştiğinde yeni kareyi ve gecikmeyi kaydeder.
"""
import urllib.request
import xml.etree.ElementTree as ET
import datetime
import time
import os
import sys

URL = 'https://view.eumetsat.int/geoserver/wms?service=WMS&version=1.3.0&request=GetCapabilities'
LOG_FILE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'reports', 'eumetsat_cadence.log')
os.makedirs(os.path.dirname(LOG_FILE), exist_ok=True)

def get_latest_frame():
    req = urllib.request.Request(URL, headers={'User-Agent': 'GercekHavaTelemetry/1.0'})
    with urllib.request.urlopen(req, timeout=10) as resp:
        xml_data = resp.read()
    root = ET.fromstring(xml_data)
    ns = {'wms': 'http://www.opengis.net/wms'}
    for layer in root.findall('.//wms:Layer', ns):
        name_el = layer.find('wms:Name', ns)
        if name_el is not None and name_el.text == 'msg_fes:clm':
            dim = layer.find('wms:Dimension[@name="time"]', ns)
            if dim is not None:
                return dim.get('default'), dim.text.strip() if dim.text else ''
    return None, None

def main():
    last_frame = None
    last_seen_time = None
    print(f"EUMETSAT Telemetry Logger started. Logging to {LOG_FILE}", flush=True)
    with open(LOG_FILE, 'a', encoding='utf-8') as f:
        f.write(f"=== TELEMETRY STARTED: {datetime.datetime.now(datetime.timezone.utc).isoformat()} ===\n")
    
    while True:
        try:
            now_utc = datetime.datetime.now(datetime.timezone.utc)
            frame, dim_text = get_latest_frame()
            if frame:
                frame_dt = datetime.datetime.fromisoformat(frame.replace('Z', '+00:00'))
                age_min = (now_utc - frame_dt).total_seconds() / 60.0
                
                if frame != last_frame:
                    interval_min = None
                    if last_frame:
                        last_frame_dt = datetime.datetime.fromisoformat(last_frame.replace('Z', '+00:00'))
                        interval_min = (frame_dt - last_frame_dt).total_seconds() / 60.0
                    
                    log_line = (
                        f"[{now_utc.strftime('%Y-%m-%d %H:%M:%S UTC')}] NEW_FRAME: {frame} | "
                        f"pub_lag: {age_min:.1f}m | "
                        f"interval: {f'{interval_min:.1f}m' if interval_min is not None else 'FIRST'} | "
                        f"dim_spec: {dim_text.split('/')[-1] if dim_text else 'N/A'}\n"
                    )
                    print(log_line.strip(), flush=True)
                    with open(LOG_FILE, 'a', encoding='utf-8') as f:
                        f.write(log_line)
                    last_frame = frame
                    last_seen_time = now_utc
        except Exception as e:
            err_line = f"[{datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC')}] ERROR: {e}\n"
            print(err_line.strip(), flush=True)
            with open(LOG_FILE, 'a', encoding='utf-8') as f:
                f.write(err_line)
        time.sleep(60)

if __name__ == '__main__':
    main()
