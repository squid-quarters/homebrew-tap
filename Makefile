CASKS := squid-quarters/tap/hyper-chamber squid-quarters/tap/hyper-chamber@beta
CASK_FILES := Casks/hyper-chamber.rb Casks/hyper-chamber@beta.rb

.PHONY: check audit-online
check:
	bash -n script/smoke-migration.sh script/test-migration-guard.sh
	bash script/test-migration-guard.sh
	ruby script/test-macos-floor.rb $(CASK_FILES)
	ruby -c Casks/hyper-chamber.rb
	ruby -c Casks/hyper-chamber@beta.rb
	brew style $(CASK_FILES)
	brew audit --cask --strict --arch=all $(CASKS)

audit-online: check
	brew audit --cask --strict --online --arch=all $(CASKS)
