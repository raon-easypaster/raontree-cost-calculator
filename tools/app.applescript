-- 라온트리 원가 계산기 — 같은 폴더의 원가계산기 HTML 을 기본 브라우저로 연다.
-- 켤 때 새 버전을 확인하고, 있으면 묻고 설치한다. 페이지의 [지금 업데이트](raontreecost://update)도 여기로 온다.
-- 앱 안의 파일은 고치지 않는다: 바꾸는 것은 앱 옆의 HTML 파일 하나뿐.
property appTitle : "라온트리 원가 계산기"
property fixedDir : "" -- 비어 있으면 이 앱이 들어 있는 폴더 (바탕화면용 개인판 앱은 빌드 때 자료 폴더 경로를 넣음)
property autoUpdate : true -- 개인판은 false (깃허브 공개판으로 덮어쓰지 않음)

on appDir()
	if fixedDir is not "" then return fixedDir
	return do shell script "dirname " & quoted form of (POSIX path of (path to me))
end appDir

on htmlPath(d)
	return do shell script "ls " & quoted form of d & "/*.html 2>/dev/null | grep -v -e '사용설명서' -e 'Manual' | head -1; true"
end htmlPath

on updater()
	return quoted form of (POSIX path of (path to me) & "Contents/Resources/update.sh")
end updater

on folderOK(d)
	if d contains "AppTranslocation" or htmlPath(d) is "" then
		display dialog "원가 계산기 파일을 찾지 못했어요." & return & return & "'라온트리원가계산기' 폴더를 통째로 [문서] 폴더로 옮긴 뒤 다시 눌러 주세요." buttons {"확인"} default button 1 with title appTitle with icon caution
		return false
	end if
	return true
end folderOK

-- askFirst: 두 번 눌러 켤 때는 묻고, 페이지에서 [지금 업데이트]로 왔을 때는 바로 설치
on checkAndInstall(d, askFirst)
	set r to do shell script "zsh " & updater() & " " & quoted form of d & " check 2>/dev/null; true"
	if r does not start with "NEW " then
		if not askFirst then
			if r starts with "OFFLINE" then
				display dialog "인터넷에 연결되지 않아 새 버전을 확인하지 못했어요." buttons {"확인"} default button 1 with title appTitle with icon caution
			else
				display dialog "이미 최신 버전입니다." buttons {"확인"} default button 1 with title appTitle with icon note
			end if
		end if
		return false
	end if
	set v to text 5 thru -1 of r
	if askFirst then
		set b to button returned of (display dialog "새 버전 v" & v & " 이 있습니다." & return & return & "지금 업데이트할까요? 자료는 그대로 남습니다." buttons {"나중에", "지금 업데이트"} default button "지금 업데이트" with title appTitle with icon note giving up after 60)
		if b is not "지금 업데이트" then return false
	end if
	set out to do shell script "zsh " & updater() & " " & quoted form of d & " install " & quoted form of v & " 2>&1; true"
	if out contains "INSTALLED" then
		display notification "v" & v & " 설치했습니다. 새 버전을 엽니다." with title appTitle
		return true
	end if
	display dialog "업데이트하지 못했어요." & return & return & out & return & return & "지금 쓰던 버전은 그대로 열립니다. 나중에 다시 해 보세요." buttons {"확인"} default button 1 with title appTitle with icon caution
	return false
end checkAndInstall

on run
	set d to appDir()
	if not folderOK(d) then return
	if autoUpdate then checkAndInstall(d, true)
	do shell script "open " & quoted form of htmlPath(d)
end run

on open location theURL
	set d to appDir()
	if not folderOK(d) then return
	if autoUpdate and theURL starts with "raontreecost://update" then
		if checkAndInstall(d, false) then do shell script "open " & quoted form of htmlPath(d)
	else
		do shell script "open " & quoted form of htmlPath(d)
	end if
end open location
