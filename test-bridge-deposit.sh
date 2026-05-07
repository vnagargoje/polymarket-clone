#!/bin/bash

# Test script for /api/bridge-deposit route
# Run this after `yarn dev` starts the server

echo "Testing /api/bridge-deposit POST endpoint..."
echo ""

# Test 1: Valid address
echo "Test 1: Valid address"
curl -X POST http://localhost:5173/api/bridge-deposit \
  -H "Content-Type: application/json" \
  -d '{"address": "0xd0F587b999725b6cEeDCbfb39149Cd046fF99699"}' \
  -v 2>&1 | grep -E "HTTP|error|addresses"

echo ""
echo "---"
echo ""

# Test 2: Invalid address (should return 400)
echo "Test 2: Invalid address format (should fail)"
curl -X POST http://localhost:5173/api/bridge-deposit \
  -H "Content-Type: application/json" \
  -d '{"address": "invalid"}' \
  -v 2>&1 | grep -E "HTTP|error"

echo ""
echo "---"
echo ""

# Test 3: Missing address (should return 400)
echo "Test 3: Missing address (should fail)"
curl -X POST http://localhost:5173/api/bridge-deposit \
  -H "Content-Type: application/json" \
  -d '{}' \
  -v 2>&1 | grep -E "HTTP|error"

echo ""
echo "---"
echo ""

# Test 4: Wrong method (GET instead of POST, should fail)
echo "Test 4: GET instead of POST (should fail)"
curl -X GET http://localhost:5173/api/bridge-deposit \
  -v 2>&1 | grep -E "HTTP|error"
