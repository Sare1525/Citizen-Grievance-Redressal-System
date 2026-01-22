# Secure Citizen Grievance Redressal (SDG 16)

## Run backend
1. cd backend
2. pip install -r requirements.txt
3. python app.py
- Backend: http://127.0.0.1:4000

## Run frontend (static server for CORS)
1. cd grievance-system
2. python -m http.server 5500
3. Open http://127.0.0.1:5500/frontend/login.html
- If your port differs, update backend/.env CORS_ORIGIN.

## Demo script
- Citizen: Sign up → Login → Submit → Track.
- Official: Login → Update status.
- Security: Show encrypted fields in storage/complaints.jsonl and HMAC chain in storage/audit.jsonl.
- UI: Cursor glow + smooth page transitions.

## Extra polish
- Analytics: charts.html (Chart.js demo).
- Export: Dashboard → Export CSV.
- Notifications: Alert + console log on status update.

## Notes
- File-based storage for hackathon demo; swap to DB later.
- Keep JWT secret and encryption keys safe in production.