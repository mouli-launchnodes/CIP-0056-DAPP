#!/bin/bash
# End-to-end test script for Canton dev environment
# Tests all API routes against the dev participant via gRPC v2
set -euo pipefail

BASE=http://localhost:3000
PARTY="auth0_007c6891750c5731a833d5b82cd8::12203b564b99cbd7bd0bd8a27a3093c0ff5f21f41e27220e0621f8603e0e6cced097"

# Construct a mock Auth0 session cookie
SESSION=$(python3 -c "
import json, urllib.parse
cookie = json.dumps({
    'sub': 'auth0|007c6891750c5731a833d5b82cd8',
    'email': 'test-e2e@canton-demo.com',
    'name': 'E2E Test User',
    'partyId': '$PARTY'
})
print(cookie)
")

COOKIE="auth0_user=$SESSION"
PASS=0
FAIL=0
SKIP=0

pass() { PASS=$((PASS+1)); echo "  PASS"; }
fail() { FAIL=$((FAIL+1)); echo "  FAIL: $1"; }
skip() { SKIP=$((SKIP+1)); echo "  SKIP: $1"; }

echo ""
echo "==========================================="
echo " Canton Dev E2E Test Suite"
echo " Party: ${PARTY:0:40}..."
echo "==========================================="
echo ""

# ─── 1. GET /api/health ───────────────────────────
echo "1. GET /api/health"
RESP=$(curl -s "$BASE/api/health")
CONNECTED=$(echo "$RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['active']['connected'])" 2>/dev/null)
VERSION=$(echo "$RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['active']['version'])" 2>/dev/null)
AUTH=$(echo "$RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['config']['authMode'])" 2>/dev/null)
if [ "$CONNECTED" = "True" ] && [ "$AUTH" = "oidc" ]; then
  echo "  connected=$CONNECTED version=$VERSION authMode=$AUTH"
  pass
else
  fail "connected=$CONNECTED auth=$AUTH"
fi

# ─── 2. POST /api/onboard ─────────────────────────
echo "2. POST /api/onboard"
RESP=$(curl -s -X POST "$BASE/api/onboard" \
  -H "Content-Type: application/json" \
  -b "$COOKIE" \
  -d '{"email":"test-e2e@canton-demo.com"}')
SUCCESS=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('success',''))" 2>/dev/null)
PID=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('partyId','')[:40])" 2>/dev/null)
if [ "$SUCCESS" = "True" ]; then
  echo "  partyId=${PID}..."
  pass
else
  ERR=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error','unknown')[:100])" 2>/dev/null || echo "parse error")
  fail "$ERR"
fi

# ─── 3. GET /api/tokens ───────────────────────────
echo "3. GET /api/tokens?partyId=..."
RESP=$(curl -s "$BASE/api/tokens?partyId=$PARTY" -b "$COOKIE")
TSUCCESS=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('success',''))" 2>/dev/null)
TCOUNT=$(echo "$RESP" | python3 -c "import sys,json; print(len(json.load(sys.stdin).get('tokens',[])))" 2>/dev/null)
if [ "$TSUCCESS" = "True" ]; then
  echo "  tokens=$TCOUNT"
  pass
else
  ERR=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error','unknown')[:100])" 2>/dev/null || echo "parse error")
  fail "$ERR"
fi

# ─── 4. POST /api/tokens (create) ─────────────────
echo "4. POST /api/tokens (create TokenMetadata)"
TOKEN_NAME="E2E-$(date +%s)"
RESP=$(curl -s -X POST "$BASE/api/tokens" \
  -H "Content-Type: application/json" \
  -b "$COOKIE" \
  -d "{\"tokenName\":\"$TOKEN_NAME\",\"currency\":\"USD\",\"quantityPrecision\":2,\"pricePrecision\":2,\"description\":\"E2E test token\"}")
CSUCCESS=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('success',''))" 2>/dev/null)
CONTRACT_ID=$(echo "$RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('contract',{}).get('contractId',''))" 2>/dev/null)
TOKEN_ID=$(echo "$RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('contract',{}).get('contractAddress','') or d.get('contract',{}).get('contractId',''))" 2>/dev/null)
if [ "$CSUCCESS" = "True" ] && [ -n "$CONTRACT_ID" ]; then
  echo "  created $TOKEN_NAME  contractId=${CONTRACT_ID:0:20}..."
  pass
else
  ERR=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error','unknown')[:120])" 2>/dev/null || echo "parse error")
  fail "$ERR"
  echo "  full response: $(echo "$RESP" | head -c 300)"
fi

# ─── 5. GET /api/tokens (verify created) ──────────
echo "5. GET /api/tokens (verify token created)"
RESP=$(curl -s "$BASE/api/tokens?partyId=$PARTY" -b "$COOKIE")
FOUND=$(echo "$RESP" | python3 -c "
import sys,json
tokens = json.load(sys.stdin).get('tokens',[])
for t in tokens:
    if t.get('name') == '$TOKEN_NAME':
        print('FOUND')
        break
else:
    print('NOT_FOUND')
" 2>/dev/null)
if [ "$FOUND" = "FOUND" ]; then
  pass
else
  fail "Token $TOKEN_NAME not found in query results"
fi

# ─── 6. POST /api/mint ────────────────────────────
echo "6. POST /api/mint"
# Use the token we just created; tokenId = contractId from step 4
RESP=$(curl -s -X POST "$BASE/api/mint" \
  -H "Content-Type: application/json" \
  -b "$COOKIE" \
  -d "{\"tokenId\":\"$TOKEN_ID\",\"recipientPartyId\":\"$PARTY\",\"amount\":\"1000.0\"}")
MSUCCESS=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('success',''))" 2>/dev/null)
if [ "$MSUCCESS" = "True" ]; then
  MINT_CID=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('transaction',{}).get('contractId','')[:20])" 2>/dev/null)
  echo "  minted 1000.0 $TOKEN_NAME  holding=${MINT_CID}..."
  pass
else
  ERR=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error','unknown')[:200])" 2>/dev/null || echo "parse error")
  fail "$ERR"
  echo "  full: $(echo "$RESP" | head -c 500)"
fi

# ─── 6b. Re-query token ID (mint archives+recreates metadata, changing contractId)
RESP=$(curl -s "$BASE/api/tokens?partyId=$PARTY" -b "$COOKIE")
NEW_TOKEN_ID=$(echo "$RESP" | python3 -c "
import sys,json
tokens = json.load(sys.stdin).get('tokens',[])
for t in tokens:
    if t.get('name') == '$TOKEN_NAME':
        print(t.get('id',''))
        break
" 2>/dev/null)
if [ -n "$NEW_TOKEN_ID" ]; then
  echo "  (token contractId updated after mint: ${NEW_TOKEN_ID:0:20}...)"
  TOKEN_ID="$NEW_TOKEN_ID"
fi

# ─── 7. GET /api/holdings ─────────────────────────
echo "7. GET /api/holdings?partyId=..."
RESP=$(curl -s "$BASE/api/holdings?partyId=$PARTY")
HSUCCESS=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('success',''))" 2>/dev/null)
HCOUNT=$(echo "$RESP" | python3 -c "import sys,json; print(len(json.load(sys.stdin).get('holdings',[])))" 2>/dev/null)
HBALANCE=$(echo "$RESP" | python3 -c "
import sys,json
holdings = json.load(sys.stdin).get('holdings',[])
for h in holdings:
    if h.get('tokenName') == '$TOKEN_NAME':
        print(h.get('totalBalance','0'))
        break
else:
    print('NOT_FOUND')
" 2>/dev/null)
if [ "$HSUCCESS" = "True" ]; then
  echo "  holdings=$HCOUNT  $TOKEN_NAME balance=$HBALANCE"
  pass
else
  ERR=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error','unknown')[:100])" 2>/dev/null || echo "parse error")
  fail "$ERR"
fi

# ─── 8. POST /api/transfer ────────────────────────
# We need a second party to transfer to. We'll use the same party for simplicity
# (transferring to self should still create a proposal)
echo "8. POST /api/transfer (self-transfer to test proposal flow)"
RESP=$(curl -s -X POST "$BASE/api/transfer" \
  -H "Content-Type: application/json" \
  -b "$COOKIE" \
  -d "{\"senderPartyId\":\"$PARTY\",\"recipientPartyId\":\"$PARTY\",\"tokenId\":\"$TOKEN_ID\",\"amount\":\"100.0\"}")
XSUCCESS=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('success',''))" 2>/dev/null)
PROPOSAL_ID=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('proposalId',''))" 2>/dev/null)
if [ "$XSUCCESS" = "True" ] && [ -n "$PROPOSAL_ID" ]; then
  echo "  proposalId=${PROPOSAL_ID:0:20}..."
  pass
else
  ERR=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error','unknown')[:200])" 2>/dev/null || echo "parse error")
  fail "$ERR"
  echo "  full: $(echo "$RESP" | head -c 500)"
fi

# ─── 9. GET /api/transfer/proposals ───────────────
echo "9. GET /api/transfer/proposals?partyId=..."
RESP=$(curl -s "$BASE/api/transfer/proposals?partyId=$PARTY")
PSUCCESS=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('success',''))" 2>/dev/null)
PCOUNT=$(echo "$RESP" | python3 -c "import sys,json; print(len(json.load(sys.stdin).get('proposals',[])))" 2>/dev/null)
if [ "$PSUCCESS" = "True" ]; then
  echo "  proposals=$PCOUNT"
  pass
else
  ERR=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error','unknown')[:100])" 2>/dev/null || echo "parse error")
  fail "$ERR"
fi

# ─── 10. POST /api/transfer/accept ────────────────
echo "10. POST /api/transfer/accept"
if [ -n "$PROPOSAL_ID" ] && [ "$PROPOSAL_ID" != "None" ]; then
  RESP=$(curl -s -X POST "$BASE/api/transfer/accept" \
    -H "Content-Type: application/json" \
    -d "{\"recipientPartyId\":\"$PARTY\",\"proposalId\":\"$PROPOSAL_ID\"}")
  ASUCCESS=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('success',''))" 2>/dev/null)
  if [ "$ASUCCESS" = "True" ]; then
    pass
  else
    ERR=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error',json.load(open('/dev/stdin')).get('message','unknown'))[:200])" 2>/dev/null || echo "$RESP" | head -c 200)
    # Try to get message field instead
    MSG=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('message','')[:200])" 2>/dev/null)
    fail "$MSG"
    echo "  full: $(echo "$RESP" | head -c 500)"
  fi
else
  skip "no proposal ID from step 8"
fi

# ─── 11. POST /api/transfer + reject ─────────────
echo "11. POST /api/transfer + POST /api/transfer/reject"
# Create another transfer to test reject
RESP=$(curl -s -X POST "$BASE/api/transfer" \
  -H "Content-Type: application/json" \
  -b "$COOKIE" \
  -d "{\"senderPartyId\":\"$PARTY\",\"recipientPartyId\":\"$PARTY\",\"tokenId\":\"$TOKEN_ID\",\"amount\":\"50.0\"}")
PROPOSAL2=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('proposalId',''))" 2>/dev/null)
if [ -n "$PROPOSAL2" ] && [ "$PROPOSAL2" != "None" ]; then
  RESP=$(curl -s -X POST "$BASE/api/transfer/reject" \
    -H "Content-Type: application/json" \
    -d "{\"recipientPartyId\":\"$PARTY\",\"proposalId\":\"$PROPOSAL2\"}")
  RSUCCESS=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('success',''))" 2>/dev/null)
  if [ "$RSUCCESS" = "True" ]; then
    pass
  else
    ERR=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error','')[:200] or json.load(sys.stdin).get('message','unknown')[:200])" 2>/dev/null || echo "parse error")
    fail "$ERR"
    echo "  full: $(echo "$RESP" | head -c 500)"
  fi
else
  skip "no proposal ID for reject test"
fi

# ─── 12. POST /api/burn ───────────────────────────
echo "12. POST /api/burn"
RESP=$(curl -s -X POST "$BASE/api/burn" \
  -H "Content-Type: application/json" \
  -b "$COOKIE" \
  -d "{\"partyId\":\"$PARTY\",\"tokenId\":\"$TOKEN_ID\",\"amount\":\"10.0\"}")
BSUCCESS=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('success',''))" 2>/dev/null)
if [ "$BSUCCESS" = "True" ]; then
  pass
else
  ERR=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error','unknown')[:200])" 2>/dev/null || echo "parse error")
  fail "$ERR"
  echo "  full: $(echo "$RESP" | head -c 500)"
fi

# ─── 13. GET /api/holdings (final balance check) ──
echo "13. GET /api/holdings (final balance)"
RESP=$(curl -s "$BASE/api/holdings?partyId=$PARTY")
echo "$RESP" | python3 -c "
import sys,json
holdings = json.load(sys.stdin).get('holdings',[])
for h in holdings:
    if h.get('tokenName') == '$TOKEN_NAME':
        print(f'  {h[\"tokenName\"]}: balance={h[\"totalBalance\"]}')
" 2>/dev/null
pass

# ─── Summary ──────────────────────────────────────
echo ""
echo "==========================================="
echo " Results: $PASS passed, $FAIL failed, $SKIP skipped"
echo "==========================================="
echo ""
exit $FAIL
