#!/bin/sh
# make test PHASE=n で Phase n までのテストを選ぶ（テスト名は TestPhase1... / TestPhase2... / TestPhase3...）
n=${1:-3}
p=""
i=1
while [ "$i" -le "$n" ]; do p="${p:+$p|}^TestPhase$i"; i=$((i+1)); done
echo "$p"
