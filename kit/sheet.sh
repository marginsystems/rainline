#!/bin/bash
out=$1; cols=$2; wide=$3; shift 3
args=(); chain=""; labels=""; i=0; tall=$(((wide*9/16+1)/2*2))
for f in "$@"; do args+=(-i "$f"); chain+="[$i:v]scale=$wide:$tall:force_original_aspect_ratio=decrease,pad=$wide:$tall:-1:-1[v$i];"; labels+="[v$i]"; i=$((i+1)); done
layout=""; for ((k=0;k<i;k++)); do x=$(( (k%cols)*wide )); y=$(( (k/cols)*tall )); layout+="${x}_${y}|"; done
nice -n 10 ffmpeg -nostdin -y -loglevel error "${args[@]}" -filter_complex "${chain}${labels}xstack=inputs=$i:layout=${layout%|}:fill=black" -frames:v 1 -q:v 3 "$out" < /dev/null
ls -la "$out" | awk '{print $5,$9}'
