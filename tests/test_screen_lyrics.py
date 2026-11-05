from kana_engine.screen_lyrics import group_frames


def frame(time,text):
    return {"timeUs":time,"hits":[{"text":text,"x":.1}] if text else []}


def test_ocr_consensus_preserves_repeated_chorus():
    rows=[frame(0,'今日の空を見て'),frame(500000,'今日の空を見て'),frame(1000000,'今日の空を見で'),frame(1500000,''),frame(2000000,''),frame(4000000,'今日の空を見て')]
    result=group_frames(rows)
    assert len(result)==2
    assert result[0]['surface']=='今日の空を見て'
    assert result[0]['agreement']==2/3
    assert not result[0]['confirmed']
    assert result[1]['startUs']==4000000


def test_ocr_frame_rounding_does_not_overlap():
    result=group_frames([frame(1000000,'今日は静かな朝です'),frame(1480000,'遥か彼方へ飛んでいく')])
    assert len(result)==2
    assert result[0]['endUs']==result[1]['startUs']
